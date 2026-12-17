// Projectiles, breath weapons, explosions, specials
import * as THREE from 'three';
import { G, V3, rand, hostile, clamp, leadAim } from './G.js';
import { heightAt } from './world.js';
import { sound, soundAt } from './audio.js';
import { hitmarker } from './hud.js';
import { COLORS } from './particles.js';
import { buildNet } from './models.js';

const tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();
const sphereGeo = new THREE.SphereGeometry(1, 12, 10);
const glowCache = new Map();
function glowMat(color, opacity = 0.95) {
  const k = color + '_' + opacity;
  if (!glowCache.has(k)) glowCache.set(k, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  return glowCache.get(k);
}

// ---------- light flashes ----------
const lights = [];
export function initLights(scene) {
  for (let i = 0; i < 5; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 260, 1.6);
    l.userData.t = 0;
    scene.add(l);
    lights.push(l);
  }
}
export function flash(pos, color, power = 1) {
  let best = lights[0];
  for (const l of lights) if (l.userData.t < best.userData.t) best = l;
  best.position.copy(pos);
  best.color.set(color);
  best.userData.t = 1;
  best.userData.p = 60000 * power;
}
function updateLights(dt) {
  for (const l of lights) {
    l.userData.t = Math.max(0, l.userData.t - dt * 3);
    l.intensity = l.userData.t * l.userData.t * (l.userData.p || 0);
  }
}

// ---------- damage helpers ----------
export function applyDamage(e, amount, type, source) {
  if (!e.alive) return;
  e.damage(amount, type, source);
  if (source === 'player') hitmarker();
}

export function explode(pos, radius, dmg, faction, opts = {}) {
  let hitAny = false;
  for (const e of G.targets) {
    if (!e.alive || !hostile(faction, e.faction)) continue;
    if (opts.kinds && !opts.kinds.includes(e.kind)) continue;
    if (Math.abs(e.pos.x - pos.x) > radius + e.bound || Math.abs(e.pos.z - pos.z) > radius + e.bound) continue;
    const d = e.distanceTo(pos);
    if (d > radius) continue;
    const f = 1 - (d / radius) * 0.6;
    let amt = dmg * f;
    if (opts.shipMul && (e.kind === 'ship' || e.kind === 'carrier')) amt *= opts.shipMul;
    e.damage(amt, opts.type || 'explosion', opts.source);
    if (opts.burn) e.burning = Math.max(e.burning || 0, opts.burn);
    if (opts.corrode) e.corrode = Math.max(e.corrode || 0, opts.corrode);
    if (opts.freeze) e.frozen = Math.max(e.frozen || 0, opts.freeze);
    if (opts.knock && e.knock) e.knock(tmp.subVectors(e.pos, pos).normalize().multiplyScalar(opts.knock));
    hitAny = true;
  }
  if (hitAny && opts.source === 'player') hitmarker();
  if (!opts.silent) effectExplosion(pos, radius, opts.color || COLORS.fire, opts.sound || 'explosion');
}

export function effectExplosion(pos, radius, color, snd = 'explosion') {
  const n = Math.min(90, 20 + radius * 2);
  G.fx.burst(pos, n, color, radius * 3, radius * 0.5, 0.6, { drag: 3, spread: radius * 0.2 });
  G.fx.burst(pos, n * 0.5, COLORS.fireCore, radius * 1.5, radius * 0.4, 0.35, { drag: 3 });
  G.smoke.burst(pos, n * 0.4, COLORS.smoke, radius * 1.2, radius * 0.7, 2.2, { drag: 1.5, grow: radius * 0.4, up: 6, alpha: 0.6 });
  flash(pos, color, clamp(radius / 20, 0.3, 3));
  soundAt(radius > 35 ? 'bigexplosion' : snd, pos, clamp(radius / 25, 0.4, 1.2), 1400);
  const d = pos.distanceTo(G.camera.position);
  G.shake = Math.max(G.shake, clamp((radius * 8) / (d + 20), 0, 1.5));
  if (pos.y < 3 && heightAt(pos.x, pos.z) < 0) splash(pos, Math.min(radius * 0.35, 7));
}

export function splash(pos, size = 6) {
  tmp3.set(pos.x, 0.5, pos.z);
  G.smoke.burst(tmp3, 12 + size * 2, COLORS.water, size * 2, 1 + size * 0.35, 1.2, { up: size * 2.5, grav: 30, drag: 0.6, alpha: 0.75 });
}

// ---------- projectiles ----------
const PTYPES = {
  plasma: { color: 0xa64dff, size: 1.6, trail: COLORS.purple, gravity: 0 },
  fireball: { color: 0xff8a20, size: 1.1, trail: COLORS.fire, gravity: 0 },
  acid: { color: 0x9cff2a, size: 1.2, trail: COLORS.acid, gravity: 45 },
  frost: { color: 0x9eefff, size: 4.5, trail: COLORS.ice, gravity: 0 },
  net: { size: 1, gravity: 18 },
  bolt: { color: 0x666666, size: 0.4, gravity: 6 },
  cannon: { color: 0x222222, size: 0.9, gravity: 12 },
};
const boltGeo = new THREE.CylinderGeometry(0.12, 0.12, 4, 4).rotateX(Math.PI / 2);
const boltMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3a });
const cannonMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.6 });

class Projectile {
  constructor(o) {
    const T = PTYPES[o.type];
    Object.assign(this, { gravity: T.gravity, radius: 1, life: 4, splash: 0, dmg: 10, size: T.size, hitKinds: null }, o);
    this.T = T;
    this.alive = true;
    if (o.type === 'net') {
      this.mesh = buildNet();
      this.mesh.scale.setScalar(1);
    } else if (o.type === 'bolt') {
      this.mesh = new THREE.Mesh(boltGeo, boltMat);
    } else if (o.type === 'cannon') {
      this.mesh = new THREE.Mesh(sphereGeo, cannonMat);
      this.mesh.scale.setScalar(this.size);
    } else {
      this.mesh = new THREE.Mesh(sphereGeo, glowMat(o.color ?? T.color));
      this.mesh.scale.setScalar(this.size);
      this.core = new THREE.Mesh(sphereGeo, glowMat(0xffffff, 0.9));
      this.core.scale.setScalar(0.5);
      this.mesh.add(this.core);
    }
    this.mesh.position.copy(this.pos);
    G.scene.add(this.mesh);
    this.age = 0;
  }
}

export function spawnProjectile(o) {
  const p = new Projectile(o);
  G.projectiles.push(p);
  return p;
}

function canHit(p, e) {
  if (!e.alive || e === p.owner) return false;
  if (!hostile(p.faction, e.faction)) return false;
  if (p.hitKinds && !p.hitKinds.includes(e.kind)) return false;
  if (e.kind === 'player' && (e.state === 'docked' || e.rollT > 0 && p.type === 'net')) return false;
  return true;
}

function impact(p, e) {
  const pos = p.pos;
  switch (p.type) {
    case 'plasma':
      explode(pos, p.splash, p.dmg, p.faction, { source: p.source, color: COLORS.purple, type: 'plasma', shipMul: 1.2 });
      G.fx.burst(pos, 30, COLORS.white, 40, 2, 0.3, { drag: 4 });
      break;
    case 'fireball':
      if (e) applyDamage(e, p.dmg, 'fire', p.source);
      explode(pos, 6, p.dmg * 0.4, p.faction, { source: p.source, color: p.trailColor || COLORS.fire, silent: false, sound: 'fire' });
      break;
    case 'acid':
      explode(pos, p.splash, p.dmg, p.faction, { source: p.source, color: COLORS.acid, corrode: 6, type: 'acid', sound: 'acid' });
      break;
    case 'frost':
      explode(pos, p.splash, p.dmg, p.faction, { source: p.source, color: COLORS.ice, freeze: 5, type: 'frost', sound: 'frost', shipMul: 1.3 });
      G.smoke.burst(pos, 50, COLORS.steam, p.splash * 1.5, p.splash * 0.4, 2.5, { grow: 10, alpha: 0.7, drag: 1.2 });
      break;
    case 'net':
      if (e && e.applyNet) e.applyNet();
      else if (pos.y < 2) splash(pos, 3);
      break;
    case 'bolt':
      if (e) { applyDamage(e, p.dmg, 'bolt', p.source); soundAt('bolt', pos, 0.8); G.smoke.burst(pos, 8, COLORS.wood, 12, 1, 0.6, {}); }
      else if (pos.y < 2) splash(pos, 2);
      break;
    case 'cannon':
      explode(pos, p.splash || 8, p.dmg, p.faction, { source: p.source, color: COLORS.fire, sound: 'cannon' });
      break;
  }
  p.alive = false;
}

export function updateProjectiles(dt) {
  const list = G.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    p.age += dt;
    if (p.alive && p.life <= 0) {
      if (p.type === 'plasma' || p.type === 'frost') impact(p, null);
      p.alive = false;
    }
    if (p.alive) {
      p.vel.y -= p.gravity * dt;
      const sp = p.vel.length() * dt;
      const steps = Math.max(1, Math.ceil(sp / 5));
      const sdt = dt / steps;
      outer: for (let s = 0; s < steps; s++) {
        p.pos.addScaledVector(p.vel, sdt);
        for (const e of G.targets) {
          if (Math.abs(e.pos.x - p.pos.x) > e.bound + p.radius || Math.abs(e.pos.z - p.pos.z) > e.bound + p.radius) continue;
          if (!canHit(p, e)) continue;
          if (e.hitTest(p.pos, p.radius)) { impact(p, e); break outer; }
        }
        const gh = heightAt(p.pos.x, p.pos.z);
        if (p.pos.y < gh || p.pos.y < 0) {
          if (p.pos.y < 0 && gh < 0 && p.type !== 'plasma' && p.type !== 'frost' && p.type !== 'acid' && p.type !== 'cannon') splash(p.pos, 3);
          impact(p, null);
          break;
        }
      }
    }
    if (!p.alive) {
      G.scene.remove(p.mesh);
      list.splice(i, 1);
      continue;
    }
    p.mesh.position.copy(p.pos);
    // visuals
    if (p.type === 'net') {
      const s = Math.min(4, 1 + p.age * 6);
      p.mesh.scale.setScalar(s);
      p.mesh.rotation.y += dt * 8;
    } else if (p.type === 'bolt' || p.type === 'cannon') {
      p.mesh.lookAt(tmp.copy(p.pos).add(p.vel));
      if (p.type === 'cannon') G.smoke.emit(p.pos.x, p.pos.y, p.pos.z, 0, 1, 0, COLORS.lightSmoke, 0.35, 2, 0.6, 3, 1, 0);
    } else {
      const c = p.trailColor || p.T.trail;
      const k = p.type === 'frost' ? 4 : 2;
      for (let j = 0; j < k; j++) {
        G.fx.emit(p.pos.x + rand(-0.5, 0.5) * p.size, p.pos.y + rand(-0.5, 0.5) * p.size, p.pos.z + rand(-0.5, 0.5) * p.size,
          rand(-3, 3), rand(-3, 3), rand(-3, 3), c, 0.8, p.size * 1.4, 0.35, -p.size, 1, 0);
      }
      if (p.type === 'plasma') p.mesh.scale.setScalar(p.size * (1 + Math.sin(p.age * 40) * 0.15));
    }
  }
  updateWaves(dt);
  updateBolts(dt);
  updateLights(dt);
}

// ---------- shockwaves ----------
const ringGeo = new THREE.TorusGeometry(1, 0.18, 6, 28);
export function spawnWave(o) {
  const mesh = new THREE.Mesh(ringGeo, glowMat(o.color ?? 0x9ad0ff, 0.7));
  mesh.position.copy(o.pos);
  mesh.lookAt(tmp.copy(o.pos).add(o.dir));
  G.scene.add(mesh);
  G.waves.push({ ...o, mesh, dist: 0, hit: new Set() });
}
function updateWaves(dt) {
  for (let i = G.waves.length - 1; i >= 0; i--) {
    const w = G.waves[i];
    w.dist += w.speed * dt;
    const r = 4 + (w.dist / w.range) * w.maxR;
    w.mesh.position.copy(w.pos).addScaledVector(w.dir, w.dist);
    w.mesh.scale.setScalar(r);
    w.mesh.material.opacity = 0.7 * (1 - w.dist / w.range);
    for (const e of G.targets) {
      if (!e.alive || w.hit.has(e) || !hostile(w.faction, e.faction)) continue;
      if (e.distanceTo(w.mesh.position) < r) {
        w.hit.add(e);
        const isShip = e.kind === 'ship' || e.kind === 'carrier' || e.kind === 'turret';
        applyDamage(e, isShip ? w.dmg : w.dragonDmg, 'shock', w.source);
        if (e.knock) e.knock(tmp.copy(w.dir).multiplyScalar(80));
        G.fx.burst(e.pos, 20, COLORS.blue, 30, 3, 0.4, {});
      }
    }
    if (Math.random() < 0.6) {
      const a = Math.random() * Math.PI * 2;
      tmp2.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyQuaternion(w.mesh.quaternion).add(w.mesh.position);
      G.fx.emit(tmp2.x, tmp2.y, tmp2.z, 0, 0, 0, COLORS.blue, 0.6, 3, 0.3, 4, 0, 0);
    }
    if (w.dist >= w.range) {
      G.scene.remove(w.mesh);
      G.waves.splice(i, 1);
    }
  }
}

// ---------- lightning ----------
const boltsVis = [];
const lightningMat = new THREE.MeshBasicMaterial({ color: 0xfff7b0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
const segGeo = new THREE.CylinderGeometry(0.35, 0.35, 1, 4).rotateX(Math.PI / 2);
export function lightningVisual(a, b, width = 1) {
  const g = new THREE.Group();
  const n = Math.max(4, Math.floor(a.distanceTo(b) / 12));
  let prev = a.clone();
  const dist = a.distanceTo(b);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    if (i < n) p.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(dist * 0.04));
    const m = new THREE.Mesh(segGeo, lightningMat);
    m.position.copy(prev).lerp(p, 0.5);
    m.scale.set(width, width, prev.distanceTo(p));
    m.lookAt(p);
    g.add(m);
    prev = p;
  }
  G.scene.add(g);
  boltsVis.push({ g, t: 0.18 });
  flash(b, 0xfff7b0, 0.8);
  G.fx.burst(b, 25, COLORS.yellow, 40, 2, 0.35, {});
}
function updateBolts(dt) {
  for (let i = boltsVis.length - 1; i >= 0; i--) {
    boltsVis[i].t -= dt;
    boltsVis[i].g.visible = Math.random() > 0.2;
    if (boltsVis[i].t <= 0) { G.scene.remove(boltsVis[i].g); boltsVis.splice(i, 1); }
  }
}

function nearestHostiles(faction, pos, range, exclude, max) {
  const out = [];
  for (const e of G.targets) {
    if (!e.alive || !hostile(faction, e.faction) || exclude.has(e)) continue;
    const d = e.distanceTo(pos);
    if (d < range) out.push([d, e]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.slice(0, max).map((x) => x[1]);
}

// ---------- player breath ----------
export class Breath {
  constructor(owner) { this.owner = owner; this.reset('plasma'); }
  reset(type) {
    this.type = type;
    this.charges = 6; this.recharge = 0;
    this.energy = 100; this.cd = 0; this.tick = 0; this.soundT = 0;
  }
  display() { return this.type === 'plasma' ? this.charges / 6 : this.energy / 100; }
  label() { return this.type === 'plasma' ? `Plasma shots ${this.charges}/6` : `${this.owner.spec.breathName}`; }
  refill() { this.charges = 6; this.energy = 100; }

  update(dt, firing, origin, aim, mul) {
    const o = this.owner;
    this.cd -= dt;
    const dir = tmp.subVectors(aim, origin).normalize();
    if (this.type === 'plasma') {
      if (this.charges < 6) { this.recharge += dt; if (this.recharge > 1.25) { this.charges++; this.recharge = 0; } }
      if (firing && this.cd <= 0 && this.charges > 0) {
        spawnProjectile({ type: 'plasma', pos: origin.clone(), vel: dir.clone().multiplyScalar(480), dmg: 80 * mul, splash: 22, radius: 1.8, life: 2.6, faction: 'ally', owner: o, source: 'player' });
        this.charges--; this.cd = 0.3;
        sound('plasma', 0.8);
        G.fx.burst(origin, 14, COLORS.purple, 25, 2.5, 0.25, {});
        flash(origin, 0xa64dff, 0.4);
      }
      return;
    }
    const regen = (amt) => { if (!firing) this.energy = Math.min(100, this.energy + amt * dt); };
    switch (this.type) {
      case 'fire': {
        regen(22);
        if (firing && this.energy > 0) {
          this.energy -= 30 * dt;
          const ov = o.vel;
          for (let k = 0; k < 10; k++) {
            const s = rand(80, 120);
            const c = Math.random() < 0.4 ? COLORS.fireCore : Math.random() < 0.5 ? COLORS.fire : COLORS.red;
            G.fx.emit(origin.x, origin.y, origin.z,
              dir.x * s + rand(-12, 12) + ov.x * 0.8, dir.y * s + rand(-12, 12) + ov.y * 0.8, dir.z * s + rand(-12, 12) + ov.z * 0.8,
              c, 0.9, rand(1.5, 3), rand(0.5, 0.75), 9, 1.2, -4);
          }
          if (Math.random() < 0.3) G.smoke.emit(origin.x + dir.x * 60, origin.y + dir.y * 60, origin.z + dir.z * 60, ov.x * 0.5, 4, ov.z * 0.5, COLORS.smoke, 0.35, 6, 1.5, 6, 1, 0);
          this.soundT -= dt;
          if (this.soundT <= 0) { sound('fire', 0.8); this.soundT = 0.12; }
          this.tick -= dt;
          if (this.tick <= 0) {
            this.tick = 0.1;
            let hit = false;
            for (const e of G.targets) {
              if (!e.alive || !hostile('ally', e.faction)) continue;
              if (e.pos.distanceTo(origin) > 95 + e.bound) continue;
              for (let d = 10; d <= 85; d += 12) {
                tmp2.copy(origin).addScaledVector(dir, d);
                if (e.hitTest(tmp2, 5 + d * 0.08)) {
                  e.damage(12 * mul, 'fire', 'player');
                  e.burning = Math.max(e.burning || 0, 6);
                  hit = true;
                  break;
                }
              }
            }
            if (hit) hitmarker();
          }
        }
        break;
      }
      case 'acid':
        regen(25);
        if (firing && this.cd <= 0 && this.energy >= 10) {
          spawnProjectile({ type: 'acid', pos: origin.clone(), vel: dir.clone().multiplyScalar(300).add(new V3(0, 12, 0)), dmg: 40 * mul, splash: 14, radius: 1.5, life: 4, faction: 'ally', owner: o, source: 'player' });
          this.energy -= 10; this.cd = 0.2;
          sound('acid', 0.6);
        }
        break;
      case 'shockwave':
        regen(20);
        if (firing && this.cd <= 0 && this.energy >= 25) {
          spawnWave({ pos: origin.clone(), dir: dir.clone(), speed: 260, range: 240, maxR: 26, dmg: 170 * mul, dragonDmg: 60 * mul, faction: 'ally', source: 'player' });
          this.energy -= 25; this.cd = 0.9;
          sound('shock');
          G.shake = Math.max(G.shake, 0.4);
        }
        break;
      case 'lightning':
        regen(25);
        if (firing && this.cd <= 0 && this.energy >= 12) {
          this.energy -= 12; this.cd = 0.4;
          sound('zap');
          // find target nearest to the aim line
          let best = null, bestScore = 0.12;
          for (const e of G.targets) {
            if (!e.alive || !hostile('ally', e.faction)) continue;
            const to = tmp2.subVectors(e.pos, origin);
            const d = to.length();
            if (d > 420) continue;
            const ang = Math.acos(clamp(to.dot(dir) / d, -1, 1)) - Math.atan(e.bound / d);
            if (ang < bestScore) { bestScore = ang; best = e; }
          }
          const end = best ? best.pos.clone() : aim.clone();
          if (best && (best.kind === 'ship' || best.kind === 'carrier')) end.y += 4;
          lightningVisual(origin.clone(), end, 1);
          if (best) {
            applyDamage(best, 70 * mul, 'lightning', 'player');
            const hitSet = new Set([best]);
            let from = best;
            for (let c = 0; c < 3; c++) {
              const next = nearestHostiles('ally', from.pos, 160, hitSet, 1)[0];
              if (!next) break;
              hitSet.add(next);
              lightningVisual(from.pos.clone(), next.pos.clone(), 0.7);
              applyDamage(next, 45 * mul, 'lightning', 'player');
              from = next;
            }
          }
        }
        break;
      case 'frost':
        regen(18);
        if (firing && this.cd <= 0 && this.energy >= 22) {
          spawnProjectile({ type: 'frost', pos: origin.clone(), vel: dir.clone().multiplyScalar(340), dmg: 260 * mul, splash: 48, radius: 5, life: 3, faction: 'ally', owner: o, source: 'player' });
          this.energy -= 22; this.cd = 0.75;
          sound('frost');
          sound('roar', 0.5);
        }
        break;
    }
  }
}

// ---------- specials (R) ----------
export function useSpecial(player) {
  const pos = player.pos, mul = player.dmgMul;
  switch (player.spec.id) {
    case 'striker':
      player.cloak = 6;
      sound('whoosh');
      G.fx.burst(pos, 40, COLORS.purple, 30, 4, 0.6, {});
      break;
    case 'ember':
      explode(pos, 70, 160 * mul, 'ally', { source: 'player', burn: 8, color: COLORS.fire, type: 'fire' });
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        G.fx.emit(pos.x, pos.y, pos.z, Math.cos(a) * 90, rand(-10, 10), Math.sin(a) * 90, COLORS.fire, 1, 6, 0.9, 10, 1.5, 0);
      }
      sound('roar');
      break;
    case 'venom':
      for (let i = 0; i < 14; i++) {
        spawnProjectile({ type: 'acid', pos: pos.clone().add(new V3(rand(-25, 25), -4, rand(-25, 25))), vel: new V3(rand(-30, 30) + player.vel.x * 0.5, -40, rand(-30, 30) + player.vel.z * 0.5), dmg: 45 * mul, splash: 16, radius: 2, life: 8, faction: 'ally', owner: player, source: 'player' });
      }
      sound('acid');
      break;
    case 'thunder':
      explode(pos, 140, 220 * mul, 'ally', { source: 'player', knock: 120, color: COLORS.blue, type: 'shock', sound: 'shock', shipMul: 1.4 });
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(ringGeo, glowMat(0x9ad0ff, 0.6));
        m.position.copy(pos);
        m.rotation.x = Math.PI / 2 + rand(-0.3, 0.3);
        G.scene.add(m);
        const start = G.time;
        const anim = () => {
          const t = (G.time - start) / 0.6;
          m.scale.setScalar(5 + t * 140);
          m.material.opacity = 0.6 * (1 - t);
          if (t < 1) requestAnimationFrame(anim); else G.scene.remove(m);
        };
        anim();
      }
      G.shake = 1.5;
      break;
    case 'storm': {
      const targets = nearestHostiles('ally', pos, 450, new Set(), 8);
      for (const t of targets) {
        const top = t.pos.clone(); top.y += 260;
        lightningVisual(top, t.pos.clone(), 2);
        applyDamage(t, 130 * mul, 'lightning', 'player');
      }
      sound('zap'); sound('shock', 0.6);
      break;
    }
    case 'mother': {
      let n = 0;
      for (const d of G.dragons) {
        if (!d.alive || d.faction === 'ally' || d.role === 'race') continue;
        if (d.pos.distanceTo(pos) > 800) continue;
        d.convertToAlly();
        n++;
      }
      explode(pos, 110, 240 * mul, 'ally', { source: 'player', freeze: 6, color: COLORS.ice, type: 'frost', sound: 'frost', kinds: ['ship', 'turret', 'target'] });
      sound('roar', 1.2);
      G.smoke.burst(pos, 80, COLORS.steam, 120, 12, 3, { grow: 15, alpha: 0.6 });
      return n;
    }
  }
  return 0;
}

// AI dragon breath: a simple, species-coloured bolt
export function aiBreath(dragon, target) {
  const origin = dragon.mouthPos();
  const speed = 230;
  const aim = leadAim(origin, target.pos, target.vel, speed, 0, tmp2);
  if (target.kind === 'ship' || target.kind === 'carrier') aim.y += 3;
  const dir = tmp.subVectors(aim, origin).normalize();
  dir.x += rand(-0.03, 0.03); dir.y += rand(-0.03, 0.03); dir.z += rand(-0.03, 0.03);
  const color = new THREE.Color(dragon.spec.accent);
  const dmg = (dragon.faction === 'enemy' ? 8 : 14) * (dragon.spec.id === 'mother' ? 4 : 1) * (dragon.dmgMul || 1);
  spawnProjectile({ type: 'fireball', pos: origin, vel: dir.multiplyScalar(speed).clone(), dmg, radius: 1.4, life: 2.5, faction: dragon.faction, owner: dragon, source: dragon.faction === 'ally' ? 'ally' : 'enemy', color: dragon.spec.accent, trailColor: color });
  soundAt('fire', origin, 0.4, 500);
}
