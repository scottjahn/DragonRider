// Ballista turrets: placed anywhere by the player, plus permanent village towers
import * as THREE from 'three';
import { G, V3, rand, wrapAngle, leadAim, hostile } from './G.js';
import { heightAt } from './world.js';
import { buildTurret } from './models.js';
import { spawnProjectile, explode } from './weapons.js';
import { message } from './hud.js';
import { sound, soundAt } from './audio.js';
import { COLORS } from './particles.js';
import { save } from './progress.js';

const tmp = new V3(), tmp2 = new V3();
export const TURRET_COST = 100;
const MAX_TURRETS = 40;

export class Turret {
  constructor(x, z, opts = {}) {
    this.kind = 'turret';
    this.faction = 'ally';
    this.permanent = !!opts.tower;
    const gh = heightAt(x, z);
    this.floating = gh < 0;
    const b = buildTurret({ floating: this.floating, tower: opts.tower });
    this.model = b.root; this.head = b.head; this.muzzle = b.muzzle;
    this.model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.pos = new V3(x, this.floating ? 0 : gh, z);
    this.model.position.copy(this.pos);
    this.model.rotation.y = rand(0, 6.28);
    G.scene.add(this.model);
    this.vel = new V3();
    this.maxHp = opts.tower ? 900 : 450; this.hp = this.maxHp;
    this.alive = true;
    this.range = opts.tower ? 420 : 360;
    this.cd = rand(0, 1); this.retarget = 0; this.target = null;
    this.topY = opts.tower ? 19 : this.floating ? 6 : 5;
    this.bound = 8;
    this.rebuild = 0;
    this.bob = rand(0, 6);
  }
  hitTest(p, r) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z, dy = p.y - this.pos.y;
    return dx * dx + dz * dz < (5 + r) ** 2 && dy > -2 - r && dy < this.topY + 3 + r;
  }
  distanceTo(p) {
    const dy = Math.max(0, this.pos.y - p.y, p.y - (this.pos.y + this.topY));
    return Math.max(0, Math.hypot(p.x - this.pos.x, p.z - this.pos.z) - 5, dy);
  }
  damage(amt) {
    if (!this.alive) return;
    this.hp -= amt;
    if (this.hp <= 0) {
      this.alive = false;
      explode(tmp.copy(this.pos).setY(this.pos.y + this.topY * 0.5), 14, 0, 'ally', { color: COLORS.fire, sound: 'cannon' });
      if (this.permanent) {
        this.model.visible = false;
        this.rebuild = 60;
      } else {
        G.scene.remove(this.model);
        message('One of your turrets was destroyed!', '#ef9a9a');
      }
    }
  }
  update(dt) {
    if (!this.alive) {
      if (this.permanent) {
        this.rebuild -= dt;
        if (this.rebuild <= 0) { this.alive = true; this.hp = this.maxHp; this.model.visible = true; }
      }
      return;
    }
    if (this.floating) {
      this.bob += dt;
      this.pos.y = Math.sin(this.bob) * 0.3;
      this.model.position.y = this.pos.y;
    }
    const pd = this.pos.distanceTo(G.player.pos);
    if (pd > 3500) return;
    this.retarget -= dt;
    if (this.retarget <= 0) {
      this.retarget = 0.5;
      let best = null, bestD = this.range;
      for (const e of G.targets) {
        if (!e.alive || !hostile('ally', e.faction)) continue;
        if (e.kind !== 'ship' && e.kind !== 'dragon') continue;
        const d = e.distanceTo(this.pos);
        // prefer ships: they are what turrets are built for
        const score = e.kind === 'ship' ? d : d + 150;
        if (score < bestD) { bestD = score; best = e; }
      }
      this.target = best;
    }
    this.cd -= dt;
    const t = this.target;
    if (!t || !t.alive) return;
    const muzzle = this.muzzle.getWorldPosition(tmp);
    const isShip = t.kind === 'ship';
    const speed = isShip ? 300 : 380;
    const tp = tmp2.copy(t.pos);
    if (isShip) tp.y += 3;
    const aim = leadAim(muzzle, tp, t.vel, speed, isShip ? 12 : 4, tp);
    const want = Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z) - this.model.rotation.y;
    this.head.rotation.y += wrapAngle(want - this.head.rotation.y) * Math.min(1, dt * 5);
    if (this.cd <= 0 && Math.abs(wrapAngle(want - this.head.rotation.y)) < 0.2) {
      const dir = aim.sub(muzzle).normalize();
      if (isShip) {
        spawnProjectile({ type: 'cannon', pos: muzzle.clone(), vel: dir.multiplyScalar(speed).clone(), dmg: 60, splash: 9, radius: 1.2, life: 4, faction: 'ally', owner: this, source: 'turret' });
        soundAt('cannon', muzzle, 0.7, 900);
        G.smoke.burst(muzzle, 8, COLORS.lightSmoke, 15, 2.5, 0.8, {});
        this.cd = this.permanent ? 1.8 : 2.0;
      } else {
        spawnProjectile({ type: 'bolt', pos: muzzle.clone(), vel: dir.multiplyScalar(speed).clone(), dmg: 22, radius: 1.5, life: 3, faction: 'ally', owner: this, source: 'turret' });
        soundAt('bolt', muzzle, 0.7, 600);
        this.cd = 1.2;
      }
    }
  }
}

// ---------- placement ----------
let ghost = null;
const ghostOk = new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: 0.45, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: 0xff5555, transparent: true, opacity: 0.45, depthWrite: false });

function placementPoint() {
  const p = G.player;
  if (G.aimHit === 'ground' || G.aimHit === 'water') {
    if (G.aimPoint.distanceTo(p.pos) < 650) return G.aimPoint;
  }
  return null;
}

export function toggleTurretMode() {
  G.turretMode = !G.turretMode;
  if (G.turretMode) {
    if (!ghost) {
      ghost = buildTurret({}).root;
      ghost.traverse((o) => { if (o.isMesh) { o.material = ghostOk; o.castShadow = false; } });
      G.scene.add(ghost);
    }
    message(`Turret placement: aim at land or water and left-click. Cost ${TURRET_COST} gold.`, '#80deea');
  }
  if (ghost) ghost.visible = G.turretMode;
  sound('click');
}

export function updateTurretPlacement(input) {
  if (!G.turretMode || !ghost) return;
  const pt = placementPoint();
  const affordable = G.progress.gold >= TURRET_COST;
  const crowded = pt && G.turrets.some((t) => t.alive && Math.hypot(t.pos.x - pt.x, t.pos.z - pt.z) < 14);
  const ok = pt && affordable && !crowded;
  ghost.visible = !!pt;
  if (pt) {
    ghost.position.set(pt.x, Math.max(0, heightAt(pt.x, pt.z)), pt.z);
    ghost.traverse((o) => { if (o.isMesh) o.material = ok ? ghostOk : ghostBad; });
  }
  if (input.clicked) {
    if (!pt) { message('Aim at the ground or sea within range to place a turret.', '#ffcc80'); sound('error'); return; }
    if (!affordable) { message(`Not enough gold (${TURRET_COST} needed). Sink hunter ships for loot!`, '#ffcc80'); sound('error'); return; }
    if (crowded) { message('Too close to another turret.', '#ffcc80'); sound('error'); return; }
    if (G.turrets.filter((t) => !t.permanent && t.alive).length >= MAX_TURRETS) { message('Turret limit reached.', '#ffcc80'); sound('error'); return; }
    G.progress.gold -= TURRET_COST;
    G.turrets.push(new Turret(pt.x, pt.z));
    sound('cannon', 0.4);
    message('Turret built! It will fire on hunter ships in range.', '#80deea');
    save();
  }
}

export function updateTurrets(dt) {
  for (let i = G.turrets.length - 1; i >= 0; i--) {
    const t = G.turrets[i];
    t.update(dt);
    if (!t.alive && !t.permanent) G.turrets.splice(i, 1);
  }
}
