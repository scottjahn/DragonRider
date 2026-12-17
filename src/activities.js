// Dragon races, arena training, and taming wild dragons
import * as THREE from 'three';
import { G, V3, rand, pick, clamp } from './G.js';
import { heightAt, HALF } from './world.js';
import { buildTarget, mat } from './models.js';
import { spawnDragon } from './ai.js';
import { explode } from './weapons.js';
import { addXP, addGold, save } from './progress.js';
import { message, centerMessage, prompt, setRaceHud } from './hud.js';
import { sound } from './audio.js';
import { COLORS } from './particles.js';

const tmp = new V3();

// ---------------- races ----------------
const ringGeo = new THREE.TorusGeometry(22, 1.6, 8, 32);
const ringMatNext = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95 });
const ringMatLater = new THREE.MeshBasicMaterial({ color: 0xb08a2a, transparent: true, opacity: 0.45 });
const ringMatFinish = new THREE.MeshBasicMaterial({ color: 0x66ff99, transparent: true, opacity: 0.95 });

class Race {
  constructor(spot) {
    this.spot = spot;
    this.rings = [];
    this.idx = 0;
    this.state = 'countdown';
    this.t = 3.5;
    this.time = 0;
    this.finishers = [];
    this.racers = [];
    // course
    let pos = new V3(spot.pos.x, spot.pos.y + 40, spot.pos.z);
    let heading = Math.atan2(-spot.pos.x, -spot.pos.z) + rand(-0.6, 0.6);
    const N = 14;
    for (let i = 0; i < N; i++) {
      heading += rand(-0.75, 0.75);
      const step = rand(260, 380);
      let nx = pos.x + Math.sin(heading) * step, nz = pos.z + Math.cos(heading) * step;
      if (Math.abs(nx) > HALF - 800 || Math.abs(nz) > HALF - 800) { heading += Math.PI * 0.6; nx = pos.x + Math.sin(heading) * step; nz = pos.z + Math.cos(heading) * step; }
      let ground = Math.max(0, heightAt(nx, nz));
      for (let k = 1; k <= 4; k++) ground = Math.max(ground, heightAt(pos.x + (nx - pos.x) * k / 4, pos.z + (nz - pos.z) * k / 4));
      const y = ground + rand(30, 90);
      const next = new V3(nx, y, nz);
      const mesh = new THREE.Mesh(ringGeo, i === N - 1 ? ringMatFinish : ringMatLater);
      mesh.position.copy(next);
      mesh.lookAt(pos);
      G.scene.add(mesh);
      this.rings.push({ pos: next, mesh });
      pos = next;
    }
    // place the player at the start
    const p = G.player;
    if (p.state !== 'flying') { p.state = 'flying'; p.dock = null; }
    p.pos.set(spot.pos.x, spot.pos.y + 40, spot.pos.z);
    const first = this.rings[0].pos;
    p.yaw = p.aimYaw = Math.atan2(first.x - p.pos.x, first.z - p.pos.z);
    p.pitch = p.aimPitch = 0;
    p.speed = 0;
    // rivals
    const pool = ['ember', 'venom', 'storm', 'striker', 'thunder'];
    for (let i = 0; i < 3; i++) {
      const right = new V3(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
      const sp = p.pos.clone().addScaledVector(right, (i - 1) * 25 + (i === 1 ? 12 : 0)).add(new V3(0, 3, -10));
      const d = spawnDragon(pick(pool), 'racer', sp, { role: 'race', yaw: p.yaw, rider: true, speedMul: rand(1.05, 1.2) + G.progress.level * 0.015 });
      d.raceIdx = 0;
      d.raceName = ['Rival Sigrun', 'Rival Bjorn', 'Rival Ylva'][i];
      d.finished = false;
      d.raceUpdate = (dt, dr) => this.racerUpdate(dt, dr);
      this.racers.push(d);
    }
    this.highlight();
    sound('ring');
  }

  highlight() {
    this.rings.forEach((r, i) => {
      r.mesh.visible = i >= this.idx;
      if (i === this.rings.length - 1) r.mesh.material = ringMatFinish;
      else r.mesh.material = i === this.idx ? ringMatNext : ringMatLater;
    });
  }

  racerUpdate(dt, d) {
    if (this.state === 'countdown') { d.speed = 0; return; }
    if (d.finished) {
      d.fly(dt, tmp.copy(this.rings[this.rings.length - 1].pos).add(new V3(Math.cos(G.time + d.slot) * 80, 60, Math.sin(G.time + d.slot) * 80)), 40);
      return;
    }
    const target = this.rings[d.raceIdx].pos;
    // rubber banding keeps races close
    const gap = d.raceIdx - this.idx;
    const band = gap > 1 ? 0.82 : gap < -1 ? 1.25 : 1;
    d.fly(dt, target, 118 * band);
    if (d.pos.distanceTo(target) < 26) {
      d.raceIdx++;
      if (d.raceIdx >= this.rings.length) {
        d.finished = true;
        this.finishers.push(d.raceName);
      }
    }
  }

  update(dt) {
    const p = G.player;
    if (this.state === 'countdown') {
      this.t -= dt;
      p.speed = 0;
      p.pos.y = this.spot.pos.y + 40;
      p.pitch = 0;
      const n = Math.ceil(this.t - 0.5);
      setRaceHud(`<div class="countdown">${n > 0 ? n : 'GO!'}</div><div>${this.spot.name}</div>`);
      if (this.t <= 0.5 && !this.goPlayed) { this.goPlayed = true; sound('levelup', 0.6); }
      if (this.t <= 0) { this.state = 'racing'; p.speed = 90; }
      return;
    }
    if (this.state === 'done') return;
    this.time += dt;
    const ring = this.rings[this.idx];
    if (p.pos.distanceTo(ring.pos) < 25 * Math.max(1, p.spec.scale * 0.6)) {
      this.idx++;
      sound('ring');
      G.fx.burst(ring.pos, 30, COLORS.yellow, 30, 3, 0.5, {});
      if (this.idx >= this.rings.length) return this.finish();
      this.highlight();
    }
    // position
    let place = 1 + this.finishers.length;
    for (const r of this.racers) {
      if (r.finished) continue;
      if (r.raceIdx > this.idx || (r.raceIdx === this.idx && r.pos.distanceTo(this.rings[this.idx].pos) < p.pos.distanceTo(this.rings[this.idx].pos))) place++;
    }
    this.place = place;
    const dist = Math.round(p.pos.distanceTo(this.rings[this.idx].pos));
    setRaceHud(`<div class="rtitle">${this.spot.name}</div>
      <div>Ring <b>${this.idx + 1}</b> / ${this.rings.length} · ${dist}m</div>
      <div>Position <b>${ordinal(place)}</b> · ${this.time.toFixed(1)}s</div>
      <div class="small">[Backspace] forfeit</div>`);
    if (p.pos.distanceTo(this.rings[this.idx].pos) > 2500 || !p.alive) this.abort('You strayed too far from the course.');
  }

  finish() {
    this.state = 'done';
    const place = 1 + this.finishers.length;
    const rewards = [[450, 160], [220, 80], [120, 40], [60, 20]][place - 1];
    const best = this.spot.best;
    if (!best || this.time < best) this.spot.best = this.time;
    centerMessage(`${ordinal(place).toUpperCase()} PLACE!`, `${this.spot.name} in ${this.time.toFixed(1)}s${best ? ` (best ${Math.min(best, this.time).toFixed(1)}s)` : ''}`, 4000);
    if (place === 1) G.progress.races++;
    addGold(rewards[1]);
    addXP(rewards[0], `Race finished ${ordinal(place)} (+${rewards[1]} gold)`);
    this.cleanup();
  }

  abort(reason) {
    message(`Race abandoned. ${reason || ''}`, '#ffcc80');
    this.state = 'done';
    this.cleanup();
  }

  cleanup() {
    for (const r of this.rings) G.scene.remove(r.mesh);
    for (const d of this.racers) { d.removed = true; G.scene.remove(d.m.root); }
    setRaceHud('');
    G.activity = null;
    save();
  }
}

function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][n] || 'th'); }

// ---------------- training arena ----------------
class TargetEntity {
  constructor(pos, training) {
    this.kind = 'target'; this.faction = 'enemy';
    this.pos = pos; this.vel = new V3();
    this.alive = true; this.bound = 8;
    this.training = training;
    this.model = buildTarget();
    this.model.position.copy(pos);
    G.scene.add(this.model);
    this.phase = rand(0, 6);
    this.base = pos.clone();
  }
  hitTest(p, r) { return p.distanceToSquared(this.pos) < (5.5 + r) ** 2; }
  distanceTo(p) { return Math.max(0, p.distanceTo(this.pos) - 5); }
  damage() {
    if (!this.alive) return;
    this.alive = false;
    G.scene.remove(this.model);
    G.fx.burst(this.pos, 30, COLORS.yellow, 30, 2.5, 0.6, {});
    G.smoke.burst(this.pos, 15, COLORS.wood, 25, 2, 1.2, { grav: 15 });
    sound('hit', 1);
    sound('coin', 0.5);
    this.training.hit();
  }
  update(dt) {
    this.phase += dt;
    this.pos.set(this.base.x + Math.sin(this.phase * 0.7) * 12, this.base.y + Math.sin(this.phase) * 4, this.base.z + Math.cos(this.phase * 0.5) * 12);
    this.model.position.copy(this.pos);
    this.model.lookAt(G.player.pos.x, this.pos.y, G.player.pos.z);
  }
}

class Training {
  constructor() {
    this.total = 15;
    this.left = 15;
    this.t = 75;
    this.targets = [];
    const c = G.sites.arena;
    for (let i = 0; i < this.total; i++) {
      const a = rand(0, Math.PI * 2), r = rand(60, 420);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const y = Math.max(0, heightAt(x, z)) + rand(20, 120);
      const t = new TargetEntity(new V3(x, y, z), this);
      this.targets.push(t);
      G.extraTargets.push(t);
    }
    centerMessage('TRAINING', `Destroy ${this.total} targets around the arena in 75 seconds`, 3000);
    sound('ring');
  }
  hit() { this.left--; if (this.left <= 0) this.finish(true); }
  update(dt) {
    if (this.done) return;
    this.t -= dt;
    for (const t of this.targets) if (t.alive) t.update(dt);
    setRaceHud(`<div class="rtitle">Arena Training — ${G.player.spec.name}</div><div>Targets left <b>${this.left}</b> · ${Math.max(0, this.t).toFixed(1)}s</div><div class="small">[Backspace] quit</div>`);
    if (this.t <= 0) this.finish(false);
  }
  finish(ok) {
    this.done = true;
    const id = G.player.spec.id;
    if (ok) {
      const lvl = G.progress.training[id] || 0;
      if (lvl < 5) {
        G.progress.training[id] = lvl + 1;
        centerMessage('TRAINING COMPLETE', `${G.player.spec.name} training ${lvl + 1}/5 — breath damage +6%`, 3500);
      } else centerMessage('TRAINING COMPLETE', `${G.player.spec.name} is fully trained!`, 3000);
      addGold(60);
      addXP(200, 'Arena training complete');
      G.player.recalc(false);
    } else {
      centerMessage('TIME UP', `${this.total - this.left}/${this.total} targets hit. Try again!`, 3000);
      addXP((this.total - this.left) * 8, 'Training effort');
    }
    this.abort();
  }
  abort() {
    for (const t of this.targets) { if (t.alive) G.scene.remove(t.model); t.alive = false; }
    G.extraTargets.length = 0;
    setRaceHud('');
    G.activity = null;
    save();
  }
}

// ---------------- interaction (E) and taming ----------------
let tameTarget = null, tameProgress = 0;

export function updateActivities(dt, input) {
  const p = G.player;
  if (G.activity) {
    G.activity.update(dt);
    if (input.pressed('Backspace') && G.activity) {
      if (G.activity instanceof Race) G.activity.abort('Forfeited.');
      else G.activity.abort();
    }
    return;
  }
  if (!p.alive || p.state === 'docked') return;

  // races
  for (const r of G.sites.races) {
    if (Math.hypot(p.pos.x - r.pos.x, p.pos.z - r.pos.z) < 90 && p.pos.y - r.pos.y < 160) {
      prompt(`[E] Start race: ${r.name}${r.best ? ` (best ${r.best.toFixed(1)}s)` : ''}`);
      if (input.pressed('KeyE')) G.activity = new Race(r);
      return;
    }
  }
  // arena
  const a = G.sites.arena;
  if (Math.hypot(p.pos.x - a.x, p.pos.z - a.z) < 110 && p.pos.y - a.y < 150) {
    const lvl = G.progress.training[p.spec.id] || 0;
    prompt(`[E] Arena training with ${p.spec.name} (${lvl}/5)`);
    if (input.pressed('KeyE')) G.activity = new Training();
    return;
  }
  // docking hint
  const dock = p.nearestDock();
  if (dock && dock.d < 140) prompt(dock.ship ? '[F] Dock on the Dragon Carrier' : '[F] Rest at the Havenhold stable');

  // taming wild dragons
  let near = null, nd = 55 * Math.max(1, p.spec.scale * 0.5);
  for (const d of G.dragons) {
    if (!d.alive || d.faction !== 'wild') continue;
    const dist = d.pos.distanceTo(p.pos);
    if (dist < nd) { nd = dist; near = d; }
  }
  if (near) {
    const allies = G.dragons.filter((d) => d.alive && d.role === 'wing').length;
    if (allies >= 10) { prompt('Your wing is full (10 dragons).'); return; }
    if (input.down('KeyE')) {
      if (tameTarget !== near) { tameTarget = near; tameProgress = 0; }
      near.taming = true;
      tameProgress += dt / (p.spec.id === 'mother' ? 0.5 : 3);
      if (Math.random() < 0.3) G.fx.emit(near.pos.x, near.pos.y + 3, near.pos.z, 0, 5, 0, COLORS.yellow, 0.8, 2, 0.8, 1, 1, 0);
      prompt(`Training wild ${near.spec.name}... ${Math.floor(tameProgress * 100)}% (keep holding E, stay close)`);
      if (tameProgress >= 1) {
        near.taming = false;
        near.convertToAlly();
        G.progress.tamed++;
        addXP(100, `Trained a wild ${near.spec.name}! It joins your wing`);
        sound('roar', 0.6);
        tameTarget = null;
      }
    } else {
      if (tameTarget) tameTarget.taming = false;
      tameTarget = null;
      tameProgress = 0;
      prompt(`[Hold E] Train the wild ${near.spec.name} to join your wing`);
    }
  } else if (tameTarget) {
    tameTarget.taming = false;
    tameTarget = null;
    tameProgress = 0;
  }
}
