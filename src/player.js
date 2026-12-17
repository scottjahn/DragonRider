// The player's dragon: flight model, landing, docking, camera, combat
import * as THREE from 'three';
import { G, V3, clamp, damp, wrapAngle, dirFromYawPitch, rand, damageMul } from './G.js';
import { heightAt, HALF } from './world.js';
import { buildDragon, animateDragon, buildNet } from './models.js';
import { SPECIES_BY_ID } from './species.js';
import { Breath, useSpecial } from './weapons.js';
import { message, damageFlash, centerMessage, renderStable } from './hud.js';
import { sound, setWind } from './audio.js';
import { COLORS } from './particles.js';
import { save } from './progress.js';

const tmp = new V3(), tmp2 = new V3(), up = new V3(0, 1, 0);

export class Player {
  constructor() {
    this.kind = 'player';
    this.faction = 'ally';
    this.alive = true;
    this.pos = new V3(-120, 190, -40);
    this.vel = new V3();
    this.yaw = Math.PI / 2; this.pitch = 0; this.roll = 0; this.speed = 55;
    this.aimYaw = Math.PI / 2; this.aimPitch = 0;
    this.state = 'flying';
    this.netted = 0; this.netStrength = 0;
    this.cloak = 0; this.specialCd = 0; this.rollT = 0; this.rollCd = 0; this.rollDir = 0;
    this.stamina = 100; this.zoom = 1; this.invuln = 0;
    this.dock = null; this.deadT = 0; this.flapBoost = 0;
    this.breath = new Breath(this);
    this.netMesh = buildNet();
    this.netMesh.visible = false;
    this.spec = null;
    this.setSpecies('striker');
  }

  get radius() { return 2.6 * this.spec.scale; }
  get bound() { return this.radius + 2; }

  setSpecies(id) {
    if (this.m) G.scene.remove(this.m.root);
    this.spec = SPECIES_BY_ID[id];
    this.m = buildDragon(this.spec, { rider: true, unique: true, riderColor: 0x2e6b3a, helmColor: 0x9a8a70 });
    this.m.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.m.root.add(this.netMesh);
    this.netMesh.scale.setScalar(4.5);
    G.scene.add(this.m.root);
    this.breath.reset(this.spec.breath);
    this.recalc(false);
    this.hp = this.maxHp;
    this.specialCd = 0;
  }

  recalc(heal) {
    const lv = G.progress.level;
    const old = this.maxHp || 1;
    this.maxHp = Math.round(this.spec.hp * (1 + 0.07 * (lv - 1)));
    this.dmgMul = damageMul();
    if (heal) this.hp = this.maxHp;
    else if (this.hp) this.hp = Math.min(this.maxHp, this.hp * (this.maxHp / old));
  }

  hitTest(p, r) { return p.distanceToSquared(this.pos) < (this.radius + r) ** 2; }
  distanceTo(p) { return Math.max(0, p.distanceTo(this.pos) - this.radius); }
  isTargetable() { return this.alive && this.state !== 'docked' && this.cloak <= 0; }

  damage(amt, type) {
    if (!this.alive || this.state === 'docked' || this.invuln > 0) return;
    this.hp -= amt;
    damageFlash();
    sound('hurt', 0.5);
    if (this.hp <= 0) this.die();
  }
  applyNet() {
    if (this.state === 'docked' || !this.alive || this.netted > 0) return;
    this.netted = 6;
    this.netStrength = 7;
    this.netMesh.visible = true;
    this.damage(6);
    sound('net');
    message('Caught in a hunter net! Mash SPACE!', '#ff8a65');
  }
  knock(v) { this.pos.addScaledVector(v, 0.15); }

  die() {
    this.alive = false;
    this.state = 'dead';
    this.deadT = 4;
    this.netted = 0;
    this.netMesh.visible = false;
    const lost = Math.floor(G.progress.gold * 0.1);
    G.progress.gold -= lost;
    centerMessage('YOU FELL', `Your dragon will recover at Havenhold. Lost ${lost} gold.`, 3800);
    sound('roar');
  }
  respawn() {
    this.alive = true;
    this.state = 'flying';
    this.hp = this.maxHp;
    this.breath.refill();
    this.stamina = 100;
    this.pos.set(G.sites.homePad.x - 90, G.sites.homePad.y + 170, G.sites.homePad.z + 20);
    this.yaw = this.aimYaw = Math.PI / 2;
    this.pitch = this.aimPitch = 0;
    this.speed = 55;
    this.invuln = 3;
  }

  // ---- docking (carriers and the Havenhold stable pad) ----
  nearestDock() {
    let best = null, bestD = Infinity;
    for (const s of G.ships) {
      if (!s.alive || s.faction !== 'ally') continue;
      const dp = s.dockPoint(tmp);
      const d = dp.distanceTo(this.pos);
      if (d < bestD) { bestD = d; best = { ship: s, d }; }
    }
    const hp = G.sites.homePad;
    const dh = Math.hypot(this.pos.x - hp.x, this.pos.y - hp.y, this.pos.z - hp.z);
    if (dh < bestD) { bestD = dh; best = { ship: null, d: dh }; }
    return best;
  }
  tryDock() {
    const d = this.nearestDock();
    if (!d || d.d > 140) {
      message('No carrier or stable in range. Fly close to a Dragon Carrier deck or the Havenhold stable pad.', '#ffcc80');
      sound('error');
      return;
    }
    this.state = 'docked';
    this.dock = d.ship;
    this.netted = 0;
    this.netMesh.visible = false;
    this.speed = 0;
    sound('roar', 0.4);
    message(d.ship ? 'Docked on the Dragon Carrier. Your dragon rests and heals.' : 'Landed at the Havenhold stable. Your dragon rests and heals.', '#90caf9');
    renderStable();
    save();
  }
  launch() {
    this.state = 'flying';
    const yaw = this.dock ? this.dock.heading : this.yaw;
    this.yaw = this.aimYaw = yaw;
    this.pitch = this.aimPitch = 0.25;
    this.pos.y += 6 * this.spec.scale;
    this.speed = 75;
    this.invuln = 1.5;
    this.dock = null;
    sound('whoosh');
  }
  switchDragon(idx) {
    const s = Object.values(SPECIES_BY_ID)[idx];
    if (!s) return;
    if (!G.progress.unlocked.includes(s.id)) { message(`${s.name} unlocks at level ${s.level}.`, '#ffcc80'); sound('error'); return; }
    if (s.id === this.spec.id) return;
    this.setSpecies(s.id);
    sound('roar', 0.7);
    message(`You now ride ${s.name}.`, '#ffd34d');
    renderStable();
    save();
  }

  mouthPos(out = new V3()) {
    this.m.root.updateMatrixWorld(true);
    return this.m.mouth.getWorldPosition(out);
  }

  // ---------------- update ----------------
  update(dt, input) {
    const sp = this.spec;
    this.invuln -= dt;
    this.cloak -= dt;
    this.specialCd -= dt;
    this.rollCd -= dt;
    if (!this.alive) return this.updateDead(dt);

    // mouse aim
    const sens = 0.0022 * (G.settings?.sens || 1);
    this.aimYaw -= input.mdx * sens;
    this.aimPitch = clamp(this.aimPitch - input.mdy * sens * (G.settings?.invert ? -1 : 1), -1.35, 1.35);
    this.zoom = clamp(this.zoom + input.wheel * 0.0012, 0.6, 2.2);

    if (this.state === 'docked') return this.updateDocked(dt, input);
    if (this.state === 'landed') this.updateLanded(dt, input);
    else this.updateFlying(dt, input);

    // breath weapon
    const canFire = input.lmb && !G.turretMode && this.netted <= 0;
    const origin = this.mouthPos(tmp2);
    this.breath.update(dt, canFire, origin, G.aimPoint, this.dmgMul);
    if (canFire && this.cloak > 0) this.cloak = Math.min(this.cloak, 0.5); // attacking breaks stealth

    // special
    if (input.pressed('KeyR')) {
      if (this.specialCd > 0) { sound('error'); message(`${sp.special} recharging (${Math.ceil(this.specialCd)}s)`, '#bbb'); }
      else {
        const n = useSpecial(this);
        this.specialCd = sp.specialCd;
        message(`${sp.special}!`, '#ffd34d');
        if (sp.id === 'mother') message(n ? `${n} dragons bowed to the Mother and joined you!` : 'No dragons nearby to command.', '#9ad0ff');
      }
    }

    // cloak visuals
    const alpha = this.cloak > 0 ? 0.18 : 1;
    for (const m of this.m.materials) {
      m.transparent = alpha < 1;
      m.opacity = alpha;
    }

    this.updateModel(dt, input);
  }

  updateFlying(dt, input) {
    const sp = this.spec;
    const agi = sp.agility * (this.netted > 0 ? 0.25 : 1);
    const turn = 1.9 * agi;
    const dyaw = wrapAngle(this.aimYaw - this.yaw);
    const yawRate = clamp(dyaw * 3.2, -turn, turn);
    this.yaw += yawRate * dt;
    const pitchRate = clamp((this.aimPitch - this.pitch) * 3.5, -turn, turn);
    this.pitch = clamp(this.pitch + pitchRate * dt, -1.4, 1.4);
    this.turnAmt = yawRate / turn;

    // speed
    const base = 62 * sp.speed;
    let target = base;
    const boosting = input.down('ShiftLeft') && this.stamina > 1 && this.netted <= 0;
    if (input.down('KeyW')) target = 100 * sp.speed;
    if (input.down('KeyS')) target = 28;
    if (boosting) {
      target = 175 * sp.speed;
      this.stamina = Math.max(0, this.stamina - 22 * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 12 * dt);
    }
    this.boosting = boosting;
    const accel = (target - this.speed) * (boosting ? 1.4 : 0.9);
    this.speed += (accel - Math.sin(this.pitch) * 32) * dt;
    this.speed = clamp(this.speed, 15, 280);
    if (this.netted > 0) this.speed = Math.min(this.speed, 22);

    const fwd = dirFromYawPitch(this.yaw, this.pitch, tmp);
    this.vel.copy(fwd).multiplyScalar(this.speed);
    // flap to climb
    this.flapBoost = 0;
    if (input.down('Space') && this.netted <= 0) { this.vel.y += 22; this.flapBoost = 1; }
    if (input.down('KeyC') || input.down('ControlLeft')) this.vel.y -= 30;
    if (this.speed < 32 && this.netted <= 0) this.vel.y -= (32 - this.speed) * 0.6;
    // nets
    if (this.netted > 0) {
      this.netted -= dt;
      this.vel.y -= 18;
      this.aimPitch = damp(this.aimPitch, -0.4, 1, dt);
      if (input.pressed('Space')) {
        this.netStrength--;
        sound('click');
        G.fx.burst(this.pos, 6, COLORS.wood, 15, 1, 0.4, {});
        if (this.netStrength <= 0) this.netted = 0;
      }
      if (this.netted <= 0) {
        this.netMesh.visible = false;
        message('Broke free of the net!', '#a5d6a7');
        sound('whoosh');
      }
    }
    // barrel roll dodge
    if (this.rollCd <= 0 && this.netted <= 0 && (input.pressed('KeyA') || input.pressed('KeyD'))) {
      this.rollDir = input.pressed('KeyA') ? -1 : 1;
      this.rollT = 0.55;
      this.rollCd = 1.1;
      sound('whoosh', 0.6);
    }
    if (this.rollT > 0) {
      this.rollT -= dt;
      const right = tmp2.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      this.vel.addScaledVector(right, this.rollDir * 70);
    }
    this.pos.addScaledVector(this.vel, dt);

    // ground / water / carrier deck
    const gh = heightAt(this.pos.x, this.pos.z);
    const clearance = 2.4 * sp.scale;
    if (this.pos.y < gh + clearance) {
      if (gh > 0 && this.speed < 58 && this.netted <= 0 && this.pitch < 0.3) {
        this.state = 'landed';
        this.pos.y = gh + clearance * 0.9;
        this.pitch = 0;
        sound('splash', 0.2);
        message('Landed. [Space] to take off.', '#ddd');
      } else {
        if (this.speed > 140 && this.pitch < -0.4) { this.damage(10, 'crash'); sound('cannon', 0.6); }
        this.pos.y = gh + clearance;
        this.pitch = Math.max(this.pitch, 0.15);
        this.aimPitch = Math.max(this.aimPitch, 0.1);
      }
    }
    if (gh < 0 && this.pos.y < clearance) {
      this.pos.y = clearance;
      this.pitch = Math.max(this.pitch, 0.05);
      if (Math.random() < 0.3) G.smoke.burst(tmp.set(this.pos.x, 0.5, this.pos.z), 2, COLORS.water, 10, 1.2, 0.6, { up: 8, grav: 25, alpha: 0.6 });
      if (this.netted > 0) this.damage(15 * dt, 'drown');
    }
    for (const s of G.ships) {
      if (s.faction !== 'ally' || !s.alive) continue;
      if (s.onDeck(this.pos, 0)) {
        const deckTop = s.pos.y + s.deckY + clearance;
        if (this.pos.y < deckTop) { this.pos.y = deckTop; this.pitch = Math.max(this.pitch, 0.05); }
      }
    }
    // world limits
    if (this.pos.y > 1700) { this.pos.y = 1700; this.aimPitch = Math.min(this.aimPitch, 0); }
    const edge = HALF - 150;
    if (Math.abs(this.pos.x) > edge || Math.abs(this.pos.z) > edge) {
      this.pos.x = clamp(this.pos.x, -edge, edge);
      this.pos.z = clamp(this.pos.z, -edge, edge);
      this.aimYaw = Math.atan2(-this.pos.x, -this.pos.z);
      message('Beyond lies only the Endless Sea. Turn back.', '#90caf9');
    }
    // boost trail
    if (boosting) {
      const tail = tmp.copy(this.pos).addScaledVector(fwd, -4 * sp.scale);
      G.smoke.emit(tail.x, tail.y, tail.z, 0, 0, 0, COLORS.steam, 0.25, 2 * sp.scale, 0.6, 4, 1, 0);
    }
    setWind(this.speed / 200);
  }

  updateLanded(dt, input) {
    const sp = this.spec;
    this.netted = 0; this.netMesh.visible = false;
    this.pitch = damp(this.pitch, 0, 6, dt);
    let mx = 0, mz = 0;
    if (input.down('KeyW')) mz += 1;
    if (input.down('KeyS')) mz -= 1;
    if (input.down('KeyA')) mx += 1;
    if (input.down('KeyD')) mx -= 1;
    const walkSpeed = (input.down('ShiftLeft') ? 30 : 14) * Math.sqrt(sp.scale);
    this.speed = 0;
    this.vel.set(0, 0, 0);
    if (mx || mz) {
      const ang = this.aimYaw + Math.atan2(mx, mz);
      this.yaw = this.yaw + wrapAngle(ang - this.yaw) * Math.min(1, dt * 6);
      const nx = this.pos.x + Math.sin(ang) * walkSpeed * dt, nz = this.pos.z + Math.cos(ang) * walkSpeed * dt;
      if (heightAt(nx, nz) > -1.5) {
        this.vel.set(nx - this.pos.x, 0, nz - this.pos.z).divideScalar(dt);
        this.pos.x = nx; this.pos.z = nz;
      }
      this.speed = walkSpeed;
    }
    this.pos.y = Math.max(heightAt(this.pos.x, this.pos.z), 0) + 2.1 * sp.scale;
    this.stamina = Math.min(100, this.stamina + 25 * dt);
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.02 * dt);
    if (input.pressed('Space')) {
      this.state = 'flying';
      this.speed = 50;
      this.pitch = 0.5;
      this.aimPitch = Math.max(this.aimPitch, 0.35);
      this.yaw = this.aimYaw;
      this.pos.y += 4 * sp.scale;
      sound('whoosh');
    }
    setWind(0.05);
  }

  updateDocked(dt, input) {
    if (this.dock && !this.dock.alive) { this.launch(); return; }
    if (this.dock) {
      this.dock.dockPoint(this.pos);
      this.pos.y += 2.1 * this.spec.scale;
      this.yaw = this.dock.heading;
    } else {
      const hp = G.sites.homePad;
      this.pos.set(hp.x, hp.y + 2.1 * this.spec.scale + 1.5, hp.z);
    }
    this.pitch = 0; this.roll = 0;
    this.vel.set(0, 0, 0);
    if (this.dock) this.vel.set(Math.sin(this.dock.heading), 0, Math.cos(this.dock.heading)).multiplyScalar(this.dock.speed);
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.15 * dt);
    this.breath.refill();
    this.stamina = 100;
    for (let i = 0; i < 6; i++) if (input.pressed('Digit' + (i + 1))) this.switchDragon(i);
    if (input.pressed('KeyF')) this.launch();
    setWind(0.05);
    this.updateModel(dt, input);
  }

  updateDead(dt) {
    this.deadT -= dt;
    const gh = Math.max(0, heightAt(this.pos.x, this.pos.z));
    if (this.pos.y > gh + 2) {
      this.pos.y -= 45 * dt;
      this.pos.addScaledVector(dirFromYawPitch(this.yaw, 0, tmp), 30 * dt);
      this.roll += dt * 3;
      G.smoke.emit(this.pos.x, this.pos.y, this.pos.z, 0, 4, 0, COLORS.smoke, 0.6, 4, 1.5, 5, 1, 0);
    }
    this.updateModel(dt, null);
    if (this.deadT <= 0) this.respawn();
  }

  updateModel(dt, input) {
    const m = this.m;
    let targetRoll = this.state === 'flying' ? clamp(-(this.turnAmt || 0) * 0.9, -1.1, 1.1) : 0;
    if (this.state === 'dead') targetRoll = this.roll;
    this.roll = damp(this.roll, targetRoll, 5, dt);
    let rollVis = this.roll;
    if (this.rollT > 0) rollVis += this.rollDir * (1 - this.rollT / 0.55) * Math.PI * 2;
    m.root.position.copy(this.pos);
    m.root.rotation.set(-this.pitch, this.yaw, rollVis, 'YXZ');
    const folded = this.state === 'landed' || this.state === 'docked';
    let flap = 0.25;
    if (this.state === 'flying') {
      flap = 0.2;
      if (input && input.down('KeyW')) flap = 0.55;
      if (this.flapBoost) flap = 0.9;
      if (this.pitch > 0.3) flap = Math.max(flap, 0.7);
      if (this.boosting) flap = 0.1;
      if (this.netted > 0) flap = 1;
      if (this.pitch < -0.4) flap = 0.05;
    }
    animateDragon(m, dt, { flap, tuck: this.boosting || this.pitch < -0.5 ? 1 : 0, folded, turn: this.turnAmt || 0 });
    if (this.netted > 0) this.netMesh.rotation.y += dt * 2;
  }

  // ---------------- camera ----------------
  updateCamera(dt, camera) {
    const sc = this.spec.scale;
    const camDir = dirFromYawPitch(this.aimYaw, this.aimPitch, tmp);
    const dist = (12 + 9 * sc + (sc > 2 ? 14 : 0)) * this.zoom * (this.state === 'docked' ? 1.4 : 1);
    const height = 3 + 2.6 * sc;
    const target = tmp2.copy(this.pos).addScaledVector(up, 1.8 * sc);
    camera.position.copy(target).addScaledVector(camDir, -dist).addScaledVector(up, height);
    const ch = Math.max(heightAt(camera.position.x, camera.position.z), 0) + 2;
    if (camera.position.y < ch) camera.position.y = ch;
    if (G.shake > 0) {
      camera.position.x += rand(-1, 1) * G.shake;
      camera.position.y += rand(-1, 1) * G.shake;
      camera.position.z += rand(-1, 1) * G.shake;
      G.shake = Math.max(0, G.shake - dt * 2.5);
    }
    const look = target.addScaledVector(camDir, 80).addScaledVector(up, height * 0.6);
    camera.lookAt(look);
    const fov = 70 + clamp((this.speed - 60) / 140, 0, 1) * 14;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = damp(camera.fov, fov, 3, dt);
      camera.updateProjectionMatrix();
      G.fx.setViewport(window.innerHeight, camera.fov);
      G.smoke.setViewport(window.innerHeight, camera.fov);
    }
  }
}
