// Dragon hunter ships and allied dragon carriers
import * as THREE from 'three';
import { G, V3, rand, pick, clamp, wrapAngle, leadAim, hostile } from './G.js';
import { heightAt, randomOceanPoint, HALF } from './world.js';
import { buildShip, SHIP_TYPES } from './models.js';
import { spawnProjectile, explode } from './weapons.js';
import { addXP, addGold } from './progress.js';
import { message } from './hud.js';
import { soundAt } from './audio.js';
import { COLORS } from './particles.js';

const tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();

export class Ship {
  constructor(typeId, x, z, heading) {
    const T = SHIP_TYPES[typeId];
    this.T = T;
    this.type = typeId;
    this.kind = T.carrier ? 'carrier' : 'ship';
    this.faction = T.faction;
    this.pos = new V3(x, 0, z);
    this.vel = new V3();
    this.heading = heading;
    this.speed = T.speed;
    this.maxHp = T.hp; this.hp = T.hp;
    this.alive = true; this.sinking = false; this.sinkT = 0; this.removed = false;
    this.burning = 0; this.corrode = 0; this.frozen = 0;
    this.halfL = T.length / 2; this.halfW = T.width / 2;
    this.bound = this.halfL + 4;
    this.home = new V3(x, 0, z);
    this.wp = null; this.stuck = 0; this.retarget = rand(0, 0.5);
    this.bob = rand(0, 6);
    this.tilt = 0; this.list = 0;
    const b = buildShip(T);
    this.model = b.root;
    this.deckY = b.deckY;
    this.weapons = b.weapons.map((w) => ({ ...w, cd: rand(1, 4), target: null }));
    this.model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    G.scene.add(this.model);
    this.escortTimer = 3;
  }

  local(p) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return [dx * c - dz * s, p.y - this.pos.y, dx * s + dz * c];
  }
  widthAt(lz) {
    const t = lz / this.halfL;
    return t > 0.35 ? this.halfW * Math.max(0.15, 1 - Math.pow((t - 0.35) / 0.65, 1.6) * 0.9) : this.halfW;
  }
  hitTest(p, r) {
    const [lx, ly, lz] = this.local(p);
    if (Math.abs(lz) > this.halfL + r) return false;
    if (ly < -this.T.draft - r || ly > this.deckY + 4 + r) return false;
    return Math.abs(lx) < this.widthAt(lz) + r;
  }
  distanceTo(p) {
    const [lx, ly, lz] = this.local(p);
    const cx = clamp(lx, -this.halfW, this.halfW), cy = clamp(ly, -this.T.draft, this.deckY + 3), cz = clamp(lz, -this.halfL, this.halfL);
    return Math.hypot(lx - cx, ly - cy, lz - cz);
  }
  onDeck(p, margin = 0) {
    const [lx, , lz] = this.local(p);
    return Math.abs(lx) < this.halfW * 0.92 + margin && Math.abs(lz) < this.halfL * 0.9 + margin;
  }
  dockPoint(out) {
    // stern third of the flight deck
    const lz = -this.halfL * 0.15;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.pos.x + s * lz, this.pos.y + this.deckY + 0.6, this.pos.z + c * lz);
  }
  worldPoint(lx, ly, lz, out) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.pos.x + c * lx + s * lz, this.pos.y + ly, this.pos.z - s * lx + c * lz);
  }

  damage(amt, type, source) {
    if (!this.alive) return;
    if (this.frozen > 0) amt *= 1.25;
    this.hp -= amt;
    if (this.hp <= 0) this.die(source);
  }

  die(source) {
    this.alive = false;
    this.sinking = true;
    this.hp = 0;
    const T = this.T;
    explode(this.worldPoint(0, this.deckY, 0, tmp), this.halfW * 2.5, 0, this.faction, { color: COLORS.fire, silent: false });
    if (this.faction === 'enemy') {
      G.progress.sunk++;
      addGold(T.gold);
      addXP(T.xp, `Sank ${T.name} (+${T.gold} gold)`);
    } else {
      message('A Dragon Carrier has been sunk! Another will be launched from Havenhold.', '#ef5350');
      G.carrierRespawn = 90;
    }
  }

  // ---------------- AI ----------------
  pickWaypoint() {
    const range = this.T.carrier ? 4500 : 2200;
    const anchor = this.T.carrier ? new V3(rand(-6000, 6000), 0, rand(-6000, 6000)) : this.home;
    this.wp = randomOceanPoint(anchor.x, anchor.z, range, -18) || randomOceanPoint(this.pos.x, this.pos.z, 1500, -12);
    this.stuck = 0;
  }

  navigate(dt, desired) {
    const T = this.T;
    // land avoidance probes
    const look = this.halfL + 50;
    const probe = (ang, d) => heightAt(this.pos.x + Math.sin(ang) * d, this.pos.z + Math.cos(ang) * d);
    const depth = -T.draft - 2;
    if (probe(this.heading, look) > depth || probe(this.heading, look * 0.5) > depth) {
      const l = probe(this.heading + 0.7, look), r = probe(this.heading - 0.7, look);
      desired = this.heading + (l < r ? 1.4 : -1.4);
      this.stuck += dt;
    }
    if (this.stuck > 10) this.pickWaypoint();
    const dh = wrapAngle(desired - this.heading);
    const tr = T.turn * (this.frozen > 0 ? 0 : 1);
    this.heading += clamp(dh, -tr * dt, tr * dt);
    const spd = this.frozen > 0 ? 0 : this.speed * (Math.abs(dh) > 1.2 ? 0.5 : 1);
    this.vel.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(spd);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    if (heightAt(nx, nz) < -T.draft * 0.5 && Math.abs(nx) < HALF - 200 && Math.abs(nz) < HALF - 200) {
      this.pos.x = nx; this.pos.z = nz;
    } else {
      this.heading += dt * 0.6;
      this.stuck += dt;
    }
  }

  findTargets() {
    const p = G.player;
    let dragon = null, dDist = 340;
    let struct = null, sDist = this.T.carrier ? 420 : 380;
    let chase = null, cDist = 1300;
    for (const e of G.targets) {
      if (!e.alive || !hostile(this.faction, e.faction)) continue;
      if (e.kind === 'player' && !p.isTargetable()) continue;
      const d = e.pos.distanceTo(this.pos);
      if (e.kind === 'dragon' || e.kind === 'player') {
        if (d < dDist) { dDist = d; dragon = e; }
        if (d < cDist) { cDist = d; chase = e; }
      } else if (e.kind === 'ship' || e.kind === 'carrier' || e.kind === 'turret') {
        if (d < sDist + e.bound) { sDist = d; struct = e; }
        if (d < cDist && e.kind !== 'turret') { cDist = d; chase = e; }
      }
    }
    this.tDragon = dragon; this.tStruct = struct; this.chase = chase;
  }

  fireWeapons(dt) {
    for (const w of this.weapons) {
      w.cd -= dt;
      let target = null;
      if (w.type === 'net') target = this.tDragon;
      else if (w.type === 'bolt') target = this.tDragon || this.tStruct;
      else if (w.type === 'cannon') target = this.tStruct && this.tStruct.kind === 'ship' ? this.tStruct : this.tDragon;
      if (!target || !target.alive) continue;
      const muzzle = w.muzzle.getWorldPosition(tmp);
      const speed = w.type === 'net' ? 150 : w.type === 'bolt' ? 260 : 300;
      const grav = w.type === 'net' ? 18 : w.type === 'bolt' ? 6 : 12;
      const tp = tmp3.copy(target.pos);
      if (target.kind === 'ship' || target.kind === 'carrier') tp.y += 3;
      const aim = leadAim(muzzle, tp, target.vel, speed, grav, tmp2);
      // turn the launcher head toward target (local yaw)
      const [lx, , lz] = this.local(aim);
      const [mx, , mz] = this.local(muzzle);
      const want = Math.atan2(lx - mx, lz - mz);
      w.head.rotation.y += wrapAngle(want - w.head.rotation.y) * Math.min(1, dt * 4);
      if (w.cd > 0 || this.frozen > 0) continue;
      const dir = aim.sub(muzzle).normalize();
      const spread = w.type === 'net' ? 0.05 : 0.03;
      dir.x += rand(-spread, spread); dir.y += rand(-spread, spread); dir.z += rand(-spread, spread);
      dir.normalize();
      if (w.type === 'net') {
        spawnProjectile({ type: 'net', pos: muzzle.clone(), vel: dir.multiplyScalar(speed).clone(), radius: 3.5, life: 4, faction: this.faction, owner: this, hitKinds: ['player', 'dragon'] });
        w.cd = rand(3.2, 5);
        soundAt('net', muzzle, 0.7, 700);
        G.smoke.burst(muzzle, 6, COLORS.lightSmoke, 10, 2, 0.6, {});
      } else if (w.type === 'bolt') {
        const dmg = target.kind === 'dragon' || target.kind === 'player' ? 10 : 35;
        spawnProjectile({ type: 'bolt', pos: muzzle.clone(), vel: dir.multiplyScalar(speed).clone(), dmg, radius: 1.2, life: 3, faction: this.faction, owner: this });
        w.cd = rand(2.2, 3.5);
        soundAt('bolt', muzzle, 0.8, 600);
      } else {
        const toShip = target.kind === 'ship';
        spawnProjectile({ type: 'cannon', pos: muzzle.clone(), vel: dir.multiplyScalar(speed).clone(), dmg: toShip ? 55 : 22, splash: toShip ? 9 : 6, radius: 1.2, life: 4, faction: this.faction, owner: this, source: 'ally' });
        w.cd = rand(1.4, 2.2);
        soundAt('cannon', muzzle, 0.7, 900);
        G.smoke.burst(muzzle, 8, COLORS.lightSmoke, 15, 2.5, 0.8, {});
      }
    }
  }

  update(dt) {
    const near = this.pos.distanceTo(G.player.pos);
    this.model.visible = near < 4200;
    if (this.sinking) return this.updateSinking(dt, near);

    // status effects
    if (this.burning > 0) {
      this.burning -= dt;
      this.damage(14 * dt, 'fire');
      if (near < 1500 && Math.random() < 0.7) {
        const p = this.worldPoint(rand(-this.halfW, this.halfW) * 0.7, this.deckY + 1, rand(-this.halfL, this.halfL) * 0.7, tmp);
        G.fx.emit(p.x, p.y, p.z, rand(-2, 2), rand(8, 16), rand(-2, 2), Math.random() < 0.5 ? COLORS.fire : COLORS.red, 0.9, rand(3, 6), 0.8, 2, 1, -5);
        if (Math.random() < 0.3) G.smoke.emit(p.x, p.y + 4, p.z, 0, 10, 0, COLORS.smoke, 0.5, 5, 3, 5, 0.5, 0);
      }
    }
    if (this.corrode > 0) {
      this.corrode -= dt;
      this.damage(16 * dt, 'acid');
      if (near < 1500 && Math.random() < 0.5) {
        const p = this.worldPoint(rand(-this.halfW, this.halfW), this.deckY * 0.5, rand(-this.halfL, this.halfL) * 0.8, tmp);
        G.fx.emit(p.x, p.y, p.z, 0, 4, 0, COLORS.acid, 0.7, 2.5, 0.8, 1, 1, 0);
      }
    }
    if (this.frozen > 0) {
      this.frozen -= dt;
      if (near < 1500 && Math.random() < 0.4) {
        const p = this.worldPoint(rand(-this.halfW, this.halfW), this.deckY + 2, rand(-this.halfL, this.halfL) * 0.8, tmp);
        G.smoke.emit(p.x, p.y, p.z, 0, 2, 0, COLORS.steam, 0.6, 4, 1.2, 3, 1, 0);
      }
    }
    if (this.T.carrier) this.hp = Math.min(this.maxHp, this.hp + 6 * dt);

    // AI
    this.retarget -= dt;
    if (this.retarget <= 0) {
      this.retarget = near < 3000 ? 0.4 : 2;
      this.findTargets();
    }
    let desired;
    if (!this.T.carrier && this.chase && this.chase.alive) {
      const to = tmp.subVectors(this.chase.pos, this.pos);
      const d = to.length();
      const ang = Math.atan2(to.x, to.z);
      desired = d > 220 ? ang : ang + Math.PI / 2; // close in, then circle broadside
    } else {
      if (!this.wp || this.wp.distanceTo(this.pos) < 120) this.pickWaypoint();
      desired = this.wp ? Math.atan2(this.wp.x - this.pos.x, this.wp.z - this.pos.z) : this.heading;
    }
    this.navigate(dt, desired);
    if (near < 3500) this.fireWeapons(dt);

    // bobbing
    this.bob += dt;
    const sz = this.T.carrier ? 0.2 : 1;
    this.pos.y = Math.sin(this.bob * 0.8) * 0.4 * sz;
    this.model.position.copy(this.pos);
    this.model.rotation.set(Math.sin(this.bob * 0.6) * 0.02 * sz, this.heading, Math.sin(this.bob * 0.9) * 0.035 * sz, 'YXZ');
    if (near < 1200 && this.speed > 1 && this.frozen <= 0 && Math.random() < 0.5) {
      const bow = this.worldPoint(rand(-1, 1) * 2, 0.4, this.halfL * 0.95, tmp);
      G.smoke.emit(bow.x, 0.4, bow.z, rand(-3, 3), 2, rand(-3, 3), COLORS.water, 0.6, 2.5 * sz + 1, 1, 2, 1, 4);
    }
  }

  updateSinking(dt, near) {
    this.sinkT += dt;
    this.pos.y -= (1.2 + this.sinkT * 0.25) * dt;
    this.tilt += dt * 0.04;
    this.list += dt * 0.06;
    this.model.position.copy(this.pos);
    this.model.rotation.set(this.tilt, this.heading, this.list, 'YXZ');
    if (near < 2000 && Math.random() < 0.8) {
      const p = this.worldPoint(rand(-this.halfW, this.halfW) * 0.6, this.deckY + 2, rand(-this.halfL, this.halfL) * 0.6, tmp);
      if (p.y > 0) {
        G.fx.emit(p.x, p.y, p.z, rand(-2, 2), rand(6, 12), rand(-2, 2), COLORS.fire, 0.8, rand(4, 8), 0.8, 3, 1, -4);
        G.smoke.emit(p.x, p.y + 3, p.z, rand(-1, 1), 12, rand(-1, 1), COLORS.smoke, 0.55, 6, 4, 6, 0.4, 0);
      } else {
        G.smoke.emit(p.x, 0.5, p.z, rand(-3, 3), 6, rand(-3, 3), COLORS.water, 0.6, 3, 1, 2, 1, 10);
      }
    }
    if (this.pos.y < -(this.T.height + 20)) {
      this.removed = true;
      G.scene.remove(this.model);
    }
  }
}

// ---------------- fleet management ----------------
const HUNTER_TARGET = 46;
let spawnTimer = 0;

function spawnFleet(cx, cz, radius, minDist) {
  const p = G.player.pos;
  for (let i = 0; i < 30; i++) {
    const pt = randomOceanPoint(cx, cz, radius, -20);
    if (!pt) continue;
    if (Math.hypot(pt.x - p.x, pt.z - p.z) < minDist) continue;
    const r = Math.random();
    const comp = r < 0.45 ? ['raider', 'raider'] : r < 0.75 ? ['warship', 'raider'] : r < 0.9 ? ['warship', 'warship', 'raider'] : ['flagship', 'warship', 'raider', 'raider'];
    const heading = rand(0, Math.PI * 2);
    comp.forEach((type, k) => {
      const off = randomOceanPoint(pt.x, pt.z, 160, -16) || pt;
      const s = new Ship(type, off.x, off.z, heading);
      s.home.copy(pt);
      G.ships.push(s);
    });
    return true;
  }
  return false;
}

export function initFleets() {
  // allied carriers near home
  for (let i = 0; i < 3; i++) spawnCarrier(i);
  // a first hunter fleet within reach of Havenhold
  spawnFleet(0, 0, 2600, 1400);
  spawnFleet(0, 0, 3200, 1600);
  // and many more across the archipelago
  let guard = 0;
  while (G.ships.filter((s) => s.faction === 'enemy').length < HUNTER_TARGET && guard++ < 80) spawnFleet(rand(-8000, 8000), rand(-8000, 8000), 2500, 1800);
}

export function spawnCarrier(i) {
  for (let k = 0; k < 200; k++) {
    const a = (i / 3) * Math.PI * 2 + rand(-0.5, 0.5) + k * 0.13;
    const r = 900 + k * 20;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // need lots of open water for a 160m ship
    let ok = true;
    for (const [dx, dz] of [[0, 0], [100, 0], [-100, 0], [0, 100], [0, -100]]) if (heightAt(x + dx, z + dz) > -25) ok = false;
    if (!ok) continue;
    const c = new Ship('carrier', x, z, a + Math.PI / 2);
    G.ships.push(c);
    return c;
  }
  return null;
}

export function updateFleets(dt) {
  for (let i = G.ships.length - 1; i >= 0; i--) {
    const s = G.ships[i];
    s.update(dt);
    if (s.removed) G.ships.splice(i, 1);
  }
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTimer = 12;
    const hunters = G.ships.filter((s) => s.faction === 'enemy' && s.alive).length;
    if (hunters < HUNTER_TARGET) {
      const p = G.player.pos;
      // reinforcements arrive somewhere out of sight, often heading toward the player
      const a = rand(0, Math.PI * 2), r = rand(2500, 4500);
      spawnFleet(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 1200, 2200) || spawnFleet(rand(-8000, 8000), rand(-8000, 8000), 2500, 2200);
    }
  }
  if (G.carrierRespawn !== undefined && G.carrierRespawn > 0) {
    G.carrierRespawn -= dt;
    if (G.carrierRespawn <= 0 && G.ships.filter((s) => s.faction === 'ally' && s.alive).length < 3) {
      spawnCarrier(Math.floor(rand(0, 3)));
      message('A new Dragon Carrier has set sail from Havenhold.', '#90caf9');
    }
  }
}
