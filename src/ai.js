// AI dragons: allied wingmen, carrier escorts, hunter-ridden enemies, wild dragons, racers
import * as THREE from 'three';
import { G, V3, rand, pick, clamp, damp, wrapAngle, dirFromYawPitch, hostile } from './G.js';
import { heightAt, HALF } from './world.js';
import { buildDragon, animateDragon, buildNet } from './models.js';
import { SPECIES_BY_ID } from './species.js';
import { aiBreath, explode, splash } from './weapons.js';
import { addXP, addGold } from './progress.js';
import { message } from './hud.js';
import { soundAt } from './audio.js';
import { COLORS } from './particles.js';

const tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();
const WILD_SPECIES = ['striker', 'ember', 'venom', 'thunder', 'storm'];

export class AIDragon {
  constructor(speciesId, faction, pos, opts = {}) {
    this.spec = SPECIES_BY_ID[speciesId];
    this.faction = faction;
    this.kind = 'dragon';
    this.role = opts.role || (faction === 'ally' ? 'wing' : faction === 'enemy' ? 'patrol' : 'wild');
    this.home = (opts.home || pos).clone();
    this.homeEntity = opts.homeEntity || null;
    this.nest = opts.nest || null;
    const riderColor = faction === 'enemy' ? 0x6e1010 : 0x2a4a7a;
    this.rider = opts.rider ?? faction !== 'wild';
    this.m = buildDragon(this.spec, { rider: this.rider, riderColor, helmColor: faction === 'enemy' ? 0x222222 : 0x8a8f96 });
    this.scaleMul = opts.scaleMul ?? 1;
    this.m.root.scale.setScalar(this.spec.scale * this.scaleMul);
    G.scene.add(this.m.root);
    this.pos = pos.clone();
    this.vel = new V3();
    this.yaw = opts.yaw ?? rand(0, Math.PI * 2);
    this.pitch = 0; this.roll = 0; this.speed = 55;
    this.maxHp = this.spec.hp * (opts.hpMul ?? (faction === 'enemy' ? 0.7 : 0.9)); this.hp = this.maxHp;
    this.alive = true; this.removed = false; this.falling = false;
    this.cd = rand(0.5, 2); this.retarget = 0; this.target = null;
    this.evade = 0; this.evadeDir = new V3();
    this.netted = 0; this.frozen = 0; this.burning = 0; this.corrode = 0; this.flee = 0;
    this.slot = opts.slot ?? 0;
    this.dmgMul = opts.dmgMul ?? 1;
    this.netMesh = null;
    this.speedMul = opts.speedMul ?? 1;
    this.turnAmt = 0;
  }

  get radius() { return 2.6 * this.spec.scale * this.scaleMul; }
  get bound() { return this.radius + 2; }
  hitTest(p, r) { return p.distanceToSquared(this.pos) < (this.radius + r) ** 2; }
  distanceTo(p) { return Math.max(0, p.distanceTo(this.pos) - this.radius); }
  mouthPos(out = new V3()) { this.m.root.updateMatrixWorld(true); return this.m.mouth.getWorldPosition(out); }

  damage(amt, type, source) {
    if (!this.alive) return;
    if (this.frozen > 0) amt *= 1.2;
    this.hp -= amt;
    if (this.faction === 'wild') this.flee = 6;
    if (this.hp <= 0) this.die(source);
  }
  applyNet() {
    if (this.netted > 0) return;
    this.netted = 4;
    this.damage(12, 'net');
    if (!this.netMesh) { this.netMesh = buildNet(); this.netMesh.scale.setScalar(4); this.m.root.add(this.netMesh); }
    this.netMesh.visible = true;
  }
  knock(v) { this.pos.addScaledVector(v, 0.3); }

  die(source) {
    this.alive = false;
    this.falling = true;
    soundAt('roar', this.pos, 0.7, 1200);
    if (this.faction === 'enemy') {
      G.progress.kills++;
      addGold(15);
      addXP(55, 'Downed a hunter dragon rider');
    } else if (this.faction === 'ally' && this.role === 'wing') {
      message('One of your wing dragons has been downed!', '#ef9a9a');
    }
  }

  convertToAlly() {
    this.faction = 'ally';
    this.role = 'wing';
    this.target = null;
    this.flee = 0;
    this.hp = this.maxHp;
    this.slot = G.dragons.filter((d) => d.alive && d.role === 'wing').length;
    G.fx.burst(this.pos, 30, COLORS.ice, 25, 3, 0.8, {});
  }

  // -------- steering --------
  fly(dt, pt, desiredSpeed) {
    const to = tmp.subVectors(pt, this.pos);
    const horiz = Math.hypot(to.x, to.z);
    let dYaw = horiz > 0.5 ? Math.atan2(to.x, to.z) : this.yaw;
    let dPitch = clamp(Math.atan2(to.y, horiz), -0.9, 0.9);
    // terrain avoidance
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const ahead = Math.max(heightAt(this.pos.x + fx * 90, this.pos.z + fz * 90), heightAt(this.pos.x + fx * 40, this.pos.z + fz * 40));
    const here = heightAt(this.pos.x, this.pos.z);
    const minY = Math.max(ahead, here, 0) + 14 + this.radius;
    if (this.pos.y < minY) dPitch = Math.max(dPitch, 0.65);
    const agi = this.spec.agility * (this.netted > 0 ? 0.2 : 1);
    const rate = 1.7 * agi;
    const yawRate = clamp(wrapAngle(dYaw - this.yaw) * 2.5, -rate, rate);
    this.yaw = wrapAngle(this.yaw + yawRate * dt);
    this.turnAmt = yawRate / rate;
    this.pitch = damp(this.pitch, dPitch, 3, dt);
    this.roll = damp(this.roll, clamp(-yawRate * 0.7, -1, 1), 4, dt);
    let spd = desiredSpeed * this.spec.speed * this.speedMul;
    if (this.frozen > 0) spd *= 0.35;
    if (this.netted > 0) spd = 18;
    this.speed = damp(this.speed, spd, 1.5, dt);
    dirFromYawPitch(this.yaw, this.pitch, this.vel).multiplyScalar(this.speed);
    if (this.netted > 0) this.vel.y -= 20;
    this.pos.addScaledVector(this.vel, dt);
    const floor = Math.max(here, 0) + 2 + this.radius * 0.5;
    if (this.pos.y < floor) this.pos.y = floor;
    if (this.pos.y > 1600) this.pos.y = 1600;
  }

  findTarget(range, anchor, kinds) {
    let best = null, bestD = range;
    const p = G.player;
    for (const e of G.targets) {
      if (!e.alive || !hostile(this.faction, e.faction)) continue;
      if (kinds && !kinds.includes(e.kind)) continue;
      if (e.kind === 'player' && !p.isTargetable()) continue;
      const d = e.pos.distanceTo(this.pos);
      if (anchor && e.pos.distanceTo(anchor) > range * 1.2) continue;
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  attack(dt, target) {
    const isNaval = target.kind === 'ship' || target.kind === 'carrier' || target.kind === 'turret';
    const tp = tmp2.copy(target.pos);
    if (isNaval) tp.y += 6;
    const d = tp.distanceTo(this.pos);
    if (this.evade > 0) {
      this.evade -= dt;
      this.fly(dt, tmp3.copy(this.pos).addScaledVector(this.evadeDir, 120), 95);
    } else {
      const approach = tmp3.copy(tp);
      if (isNaval && d > 160) approach.y += 60;
      this.fly(dt, approach, d > 220 ? 100 : 75);
      if (d < (isNaval ? 45 + target.bound * 0.3 : 32)) {
        this.evade = rand(1.2, 2.2);
        this.evadeDir.set(rand(-1, 1), rand(0.3, 0.9), rand(-1, 1)).normalize();
      }
    }
    // fire if roughly facing the target
    this.cd -= dt;
    if (this.cd <= 0 && d < 280 && this.netted <= 0) {
      const fwd = dirFromYawPitch(this.yaw, this.pitch, tmp);
      const to = tmp3.subVectors(tp, this.pos).normalize();
      if (fwd.dot(to) > 0.92) {
        aiBreath(this, target);
        this.cd = this.faction === 'enemy' ? rand(1.4, 2.4) : rand(0.9, 1.6);
      }
    }
  }

  update(dt) {
    const p = G.player;
    const distP = this.pos.distanceTo(p.pos);
    this.m.root.visible = distP < 3500;
    if (this.falling) return this.updateFalling(dt);

    // status
    if (this.burning > 0) { this.burning -= dt; this.damage(5 * dt, 'fire'); if (Math.random() < 0.4) G.fx.emit(this.pos.x, this.pos.y, this.pos.z, 0, 5, 0, COLORS.fire, 0.8, 3, 0.5, 2, 1, 0); }
    if (this.corrode > 0) { this.corrode -= dt; this.damage(6 * dt, 'acid'); }
    if (this.frozen > 0) this.frozen -= dt;
    if (this.netted > 0) {
      this.netted -= dt;
      if (this.netted <= 0 && this.netMesh) this.netMesh.visible = false;
    }
    if (this.faction === 'ally' && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + 2 * dt);

    this.retarget -= dt;
    switch (this.role) {
      case 'wing': this.updateWing(dt); break;
      case 'escort': this.updateEscort(dt); break;
      case 'patrol': this.updatePatrol(dt); break;
      case 'wild': this.updateWild(dt); break;
      case 'race': if (this.raceUpdate) this.raceUpdate(dt, this); break;
    }
    this.updateModel(dt);
  }

  updateWing(dt) {
    const p = G.player;
    if (this.retarget <= 0) {
      this.retarget = 1;
      this.target = this.findTarget(650, p.pos, ['dragon', 'ship', 'turret', 'target']);
      if (this.target && this.target.kind === 'target') this.target = null;
    }
    if (this.target && this.target.alive && this.target.pos.distanceTo(p.pos) < 900) return this.attack(dt, this.target);
    // formation
    if (p.state === 'flying' && p.alive) {
      const side = this.slot % 2 === 0 ? 1 : -1;
      const row = Math.floor(this.slot / 2) + 1;
      const right = tmp3.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
      const fwd = dirFromYawPitch(p.yaw, 0, tmp2);
      const slot = new V3().copy(p.pos).addScaledVector(right, side * (14 + row * 10) * p.spec.scale).addScaledVector(fwd, -(14 + row * 12) * p.spec.scale);
      slot.y += 4 + row * 3;
      const d = slot.distanceTo(this.pos);
      this.fly(dt, slot.addScaledVector(fwd, 30), clamp(p.speed / this.spec.speed + d * 0.6, 30, 220));
    } else {
      // circle above the player
      const a = G.time * 0.4 + this.slot * 1.3;
      const c = tmp3.set(p.pos.x + Math.cos(a) * 70, Math.max(p.pos.y, heightAt(p.pos.x, p.pos.z)) + 60 + this.slot * 6, p.pos.z + Math.sin(a) * 70);
      this.fly(dt, c, 55);
    }
  }

  updateEscort(dt) {
    const c = this.homeEntity;
    if (!c || !c.alive) { this.role = 'wing'; return; }
    if (this.retarget <= 0) {
      this.retarget = 1;
      this.target = this.findTarget(800, c.pos, ['dragon', 'ship', 'player']);
    }
    if (this.target && this.target.alive) return this.attack(dt, this.target);
    const a = G.time * 0.25 + this.slot * Math.PI;
    this.fly(dt, tmp3.set(c.pos.x + Math.cos(a) * 180, 90 + this.slot * 15, c.pos.z + Math.sin(a) * 180), 60);
  }

  updatePatrol(dt) {
    const anchor = this.homeEntity && this.homeEntity.alive ? this.homeEntity.pos : this.home;
    if (this.retarget <= 0) {
      this.retarget = 1;
      this.target = this.findTarget(950, null, ['player', 'dragon', 'carrier', 'turret']);
    }
    if (this.target && this.target.alive && this.target.pos.distanceTo(anchor) < 2500) {
      if (this.target.kind !== 'player' || G.player.isTargetable()) return this.attack(dt, this.target);
    }
    const a = G.time * 0.3 + this.slot * 2.1;
    this.fly(dt, tmp3.set(anchor.x + Math.cos(a) * 250, 120 + this.slot * 20, anchor.z + Math.sin(a) * 250), 55);
  }

  updateWild(dt) {
    const p = G.player;
    if (this.flee > 0) {
      this.flee -= dt;
      const away = tmp3.subVectors(this.pos, p.pos).normalize().multiplyScalar(200).add(this.pos);
      away.y = Math.max(away.y, this.home.y + 80);
      return this.fly(dt, away, 110);
    }
    if (this.taming) {
      // circle near the player while being trained
      const a = G.time * 0.8 + this.slot;
      return this.fly(dt, tmp3.set(p.pos.x + Math.cos(a) * 30, p.pos.y + 5, p.pos.z + Math.sin(a) * 30), Math.max(25, p.speed));
    }
    if (!this.wander || this.wander.distanceTo(this.pos) < 40) {
      const a = rand(0, Math.PI * 2), r = rand(50, 380);
      this.wander = new V3(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
      this.wander.y = Math.max(0, heightAt(this.wander.x, this.wander.z)) + rand(30, 140);
    }
    this.fly(dt, this.wander, 42);
  }

  updateFalling(dt) {
    this.pitch = damp(this.pitch, -0.9, 1.5, dt);
    this.roll += dt * 2.5;
    dirFromYawPitch(this.yaw, this.pitch, this.vel).multiplyScalar(55);
    this.vel.y -= 20;
    this.pos.addScaledVector(this.vel, dt);
    if (Math.random() < 0.7) G.smoke.emit(this.pos.x, this.pos.y, this.pos.z, 0, 3, 0, COLORS.smoke, 0.55, 4, 1.8, 5, 1, 0);
    const gh = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < Math.max(gh, 0) + 1) {
      if (gh < 0) splash(this.pos, 8); else explode(this.pos, 10, 0, this.faction, { color: COLORS.fire, sound: 'cannon' });
      this.removed = true;
      G.scene.remove(this.m.root);
    }
    this.updateModel(dt);
  }

  updateModel(dt) {
    const m = this.m;
    m.root.position.copy(this.pos);
    m.root.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    let flap = 0.3;
    if (this.pitch > 0.25) flap = 0.75;
    if (this.pitch < -0.3) flap = 0.08;
    if (this.netted > 0) flap = 1;
    if (this.falling) flap = 0.9;
    if (m.root.visible) animateDragon(m, dt, { flap, tuck: this.speed > 100 ? 1 : 0, folded: false, turn: this.turnAmt });
  }
}

// ---------------- spawning ----------------
let enemyTimer = 8;
let escortTimer = 2;

export function spawnDragon(species, faction, pos, opts) {
  const d = new AIDragon(species, faction, pos, opts);
  G.dragons.push(d);
  return d;
}

export function initDragons() {
  const p = G.player;
  // two loyal wingmen to start
  spawnDragon('ember', 'ally', p.pos.clone().add(new V3(20, 5, 20)), { role: 'wing', slot: 0 });
  spawnDragon('venom', 'ally', p.pos.clone().add(new V3(-20, 5, 20)), { role: 'wing', slot: 1 });
  for (const n of G.sites.nests) refillNest(n, 3);
}

function refillNest(nest, count) {
  for (let i = 0; i < count; i++) {
    const pos = nest.pos.clone().add(new V3(rand(-80, 80), rand(40, 120), rand(-80, 80)));
    const d = spawnDragon(pick(WILD_SPECIES), 'wild', pos, { role: 'wild', home: nest.pos, nest, rider: false, hpMul: 0.8, slot: i });
    nest.dragons.push(d);
  }
}

export function updateDragons(dt) {
  for (let i = G.dragons.length - 1; i >= 0; i--) {
    const d = G.dragons[i];
    d.update(dt);
    if (d.removed) { G.dragons.splice(i, 1); continue; }
    // despawn enemies that wandered far away from the action
    if (d.faction === 'enemy' && d.pos.distanceTo(G.player.pos) > 6000) {
      G.scene.remove(d.m.root);
      G.dragons.splice(i, 1);
    }
  }
  // keep wing slots compact
  let slot = 0;
  for (const d of G.dragons) if (d.alive && d.role === 'wing') d.slot = slot++;

  // hunter dragon riders launch from nearby fleets
  enemyTimer -= dt;
  if (enemyTimer <= 0) {
    enemyTimer = rand(18, 30);
    const enemies = G.dragons.filter((d) => d.alive && d.faction === 'enemy').length;
    const p = G.player.pos;
    if (enemies < 9 && G.player.state !== 'docked') {
      const ships = G.ships.filter((s) => s.alive && s.faction === 'enemy' && s.type !== 'raider' && s.pos.distanceTo(p) < 2600 && s.pos.distanceTo(p) > 500);
      const ship = pick(ships);
      if (ship) {
        const n = ship.type === 'flagship' ? 3 : 2;
        for (let i = 0; i < n; i++) {
          spawnDragon(pick(['ember', 'venom', 'thunder', 'striker']), 'enemy', ship.pos.clone().add(new V3(rand(-20, 20), 30 + i * 8, rand(-20, 20))), { role: 'patrol', homeEntity: ship, slot: i, scaleMul: 0.9 });
        }
        message(`Hunter dragon riders launched from a ${ship.T.name}!`, '#ff8a65');
      }
    }
  }
  // carrier escorts
  escortTimer -= dt;
  if (escortTimer <= 0) {
    escortTimer = 20;
    for (const c of G.ships) {
      if (!c.alive || c.faction !== 'ally') continue;
      const have = G.dragons.filter((d) => d.alive && d.role === 'escort' && d.homeEntity === c).length;
      for (let i = have; i < 2; i++) {
        spawnDragon(pick(['ember', 'venom', 'thunder']), 'ally', c.pos.clone().add(new V3(0, 40, 0)), { role: 'escort', homeEntity: c, slot: i });
      }
    }
  }
  // nests repopulate slowly
  for (const n of G.sites.nests) {
    n.dragons = n.dragons.filter((d) => d.alive && d.faction === 'wild');
    if (n.dragons.length < 3) {
      n.timer -= dt;
      if (n.timer <= 0) { n.timer = 90; refillNest(n, 1); }
    }
  }
}
