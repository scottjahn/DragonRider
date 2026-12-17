// Fog-of-war world map: the chart fills in as you explore
import { G } from './G.js';
import { HALF, heightAt, terrainColor } from './world.js';
import { addXP } from './progress.js';

const SIZE = 640;
const SCALE = (2 * HALF) / SIZE; // world units per map pixel

export class WorldMap {
  constructor() {
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = SIZE;
    this.mask = document.createElement('canvas');
    this.mask.width = this.mask.height = SIZE;
    this.revealed = document.createElement('canvas');
    this.revealed.width = this.revealed.height = SIZE;
    this.tmp = document.createElement('canvas');
    this.tmp.width = this.tmp.height = SIZE;
    this.parch = document.createElement('canvas');
    this.parch.width = this.parch.height = SIZE;
    this.mctx = this.mask.getContext('2d');
    this.dirty = true;
    this.revealTimer = 0;
    this.compTimer = 0;
    this.visited = new Set();
    this.GRID = 160;
    this.grid = new Uint8Array(this.GRID * this.GRID);
    this.buildBase();
    this.buildParchment();
  }

  buildBase() {
    const ctx = this.base.getContext('2d');
    const img = ctx.createImageData(SIZE, SIZE);
    const H = new Float32Array(SIZE * SIZE);
    for (let py = 0; py < SIZE; py++) for (let px = 0; px < SIZE; px++) {
      H[py * SIZE + px] = heightAt(-HALF + (px + 0.5) * SCALE, -HALF + (py + 0.5) * SCALE);
    }
    const c = [0, 0, 0];
    for (let py = 0; py < SIZE; py++) for (let px = 0; px < SIZE; px++) {
      const i = py * SIZE + px;
      const h = H[i];
      let r, g, b;
      if (h < 0) {
        const t = Math.min(1, -h / 80);
        r = 120 - 60 * t; g = 170 - 60 * t; b = 185 - 40 * t;
        if (h > -6) { r += 30; g += 25; b += 15; }
      } else {
        const hx = px > 0 ? H[i - 1] : h, hy = py > 0 ? H[i - SIZE] : h;
        const shade = Math.max(0.6, Math.min(1.35, 1 + ((h - hx) + (h - hy)) / 60));
        terrainColor(h, 0, 0, 0, c);
        r = c[0] * 235 * shade; g = c[1] * 235 * shade; b = c[2] * 235 * shade;
        if (h < 3) { r = 205; g = 185; b = 135; }
      }
      // contour lines
      if (h > 0 && Math.floor(h / 80) !== Math.floor((px > 0 ? H[i - 1] : h) / 80)) { r *= 0.7; g *= 0.7; b *= 0.7; }
      const k = i * 4;
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  buildParchment() {
    const ctx = this.parch.getContext('2d');
    ctx.fillStyle = '#cbb488';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${90 + Math.random() * 60},${70 + Math.random() * 40},${40},${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * SIZE, Math.random() * SIZE, 2 + Math.random() * 10, 2 + Math.random() * 10);
    }
    ctx.strokeStyle = 'rgba(80,60,30,0.15)';
    for (let i = 0; i <= SIZE; i += SIZE / 10) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, SIZE); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(SIZE, i); ctx.stroke();
    }
  }

  toMap(x, z) { return [(x + HALF) / SCALE, (z + HALF) / SCALE]; }

  reveal(x, z, radius) {
    const [px, py] = this.toMap(x, z);
    const r = radius / SCALE;
    const g = this.mctx.createRadialGradient(px, py, r * 0.4, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    this.mctx.fillStyle = g;
    this.mctx.beginPath();
    this.mctx.arc(px, py, r, 0, Math.PI * 2);
    this.mctx.fill();
    this.dirty = true;
    const cs = (2 * HALF) / this.GRID, gr = (radius * 0.75) / cs;
    const gx = (x + HALF) / cs, gz = (z + HALF) / cs;
    for (let j = Math.floor(gz - gr); j <= Math.ceil(gz + gr); j++) for (let i = Math.floor(gx - gr); i <= Math.ceil(gx + gr); i++) {
      if (i < 0 || j < 0 || i >= this.GRID || j >= this.GRID) continue;
      if ((i + 0.5 - gx) ** 2 + (j + 0.5 - gz) ** 2 <= gr * gr) this.grid[j * this.GRID + i] = 1;
    }
  }

  isRevealed(x, z) {
    const cs = (2 * HALF) / this.GRID;
    const i = Math.floor((x + HALF) / cs), j = Math.floor((z + HALF) / cs);
    if (i < 0 || j < 0 || i >= this.GRID || j >= this.GRID) return false;
    return this.grid[j * this.GRID + i] === 1;
  }

  update(dt) {
    const p = G.player;
    this.revealTimer -= dt;
    if (this.revealTimer <= 0) {
      this.revealTimer = 0.25;
      const alt = Math.max(0, p.pos.y - Math.max(0, heightAt(p.pos.x, p.pos.z)));
      this.reveal(p.pos.x, p.pos.z, Math.min(1300, 450 + alt * 1.3));
      // exploration rewards: 20x20 grid of regions
      const cell = Math.floor((p.pos.x + HALF) / 1000) + ',' + Math.floor((p.pos.z + HALF) / 1000);
      if (!this.visited.has(cell)) {
        this.visited.add(cell);
        if (this.visited.size > 1) {
          G.progress.explored++;
          addXP(15, 'Explored new region');
        }
      }
    }
    this.compTimer -= dt;
    if (this.dirty && this.compTimer <= 0) {
      this.compTimer = 0.4;
      this.dirty = false;
      const t = this.tmp.getContext('2d');
      t.globalCompositeOperation = 'source-over';
      t.clearRect(0, 0, SIZE, SIZE);
      t.drawImage(this.base, 0, 0);
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(this.mask, 0, 0);
      const r = this.revealed.getContext('2d');
      r.drawImage(this.parch, 0, 0);
      r.drawImage(this.tmp, 0, 0);
    }
  }

  maskData() { return this.mask.toDataURL('image/png'); }
  loadMask(url, visited) {
    const img = new Image();
    img.onload = () => {
      this.mctx.drawImage(img, 0, 0);
      this.dirty = true;
      const d = this.mctx.getImageData(0, 0, SIZE, SIZE).data;
      const step = SIZE / this.GRID;
      for (let j = 0; j < this.GRID; j++) for (let i = 0; i < this.GRID; i++) {
        const px = Math.floor((i + 0.5) * step), py = Math.floor((j + 0.5) * step);
        if (d[(py * SIZE + px) * 4 + 3] > 100) this.grid[j * this.GRID + i] = 1;
      }
    };
    img.src = url;
  }
  revealedFraction() {
    let n = 0;
    for (let i = 0; i < this.grid.length; i++) n += this.grid[i];
    return n / this.grid.length;
  }

  // ---- drawing ----
  drawMarkers(ctx, toScreen, scale, big) {
    const p = G.player;
    const dot = (x, z, color, r, shape = 'circle', label) => {
      const [sx, sy] = toScreen(x, z);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (shape === 'square') ctx.rect(sx - r, sy - r, r * 2, r * 2);
      else if (shape === 'diamond') { ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r, sy); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r, sy); ctx.closePath(); }
      else ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      if (label && big) {
        ctx.font = 'bold 12px Georgia';
        ctx.fillStyle = '#2a1a08';
        ctx.fillText(label, sx + r + 3, sy + 4);
      }
    };
    const revealedAt = (x, z) => this.isRevealed(x, z);
    const s = G.sites;
    dot(s.home.x, s.home.z, '#2a5aa0', 6, 'square', 'Havenhold');
    dot(s.arena.x, s.arena.z, '#e07a20', 4, 'diamond', big ? 'Training Arena' : null);
    for (const v of s.villages) if (revealedAt(v.pos.x, v.pos.z)) dot(v.pos.x, v.pos.z, '#2a5aa0', 5, 'square', v.name);
    for (const r of s.races) if (revealedAt(r.pos.x, r.pos.z)) dot(r.pos.x, r.pos.z, '#ffd34d', 5, 'diamond', r.name);
    for (const n of s.nests) if (revealedAt(n.pos.x, n.pos.z)) dot(n.pos.x, n.pos.z, '#9b5cff', 5, 'circle', big ? 'Wild Dragon Nest' : null);
    for (const t of G.turrets) if (t.alive && !t.permanent) dot(t.pos.x, t.pos.z, '#4fc3f7', 2.5, 'square');
    for (const sh of G.ships) {
      if (!sh.alive) continue;
      const d = sh.pos.distanceTo(p.pos);
      if (sh.faction === 'ally') dot(sh.pos.x, sh.pos.z, '#3d8bff', big ? 6 : 5, 'square', big ? 'Dragon Carrier' : null);
      else if (d < 2600) dot(sh.pos.x, sh.pos.z, '#e53935', sh.type === 'flagship' ? 5 : sh.type === 'warship' ? 4 : 3);
    }
    for (const dr of G.dragons) {
      if (!dr.alive || dr.pos.distanceTo(p.pos) > 2000) continue;
      const c = dr.faction === 'ally' ? '#7fd3ff' : dr.faction === 'enemy' ? '#ff7043' : dr.faction === 'wild' ? '#c39bff' : '#ffd34d';
      dot(dr.pos.x, dr.pos.z, c, 2.2);
    }
    if (G.activity && G.activity.rings) {
      const a = G.activity;
      for (let i = a.idx; i < Math.min(a.rings.length, a.idx + 3); i++) dot(a.rings[i].pos.x, a.rings[i].pos.z, i === a.idx ? '#ffeb3b' : '#bfa830', i === a.idx ? 4 : 3, 'circle');
    }
    // player arrow
    const [sx, sy] = toScreen(p.pos.x, p.pos.z);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const L = big ? 11 : 9;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + fx * L, sy + fz * L);
    ctx.lineTo(sx - fx * L * 0.6 + fz * L * 0.55, sy - fz * L * 0.6 - fx * L * 0.55);
    ctx.lineTo(sx - fx * L * 0.3, sy - fz * L * 0.3);
    ctx.lineTo(sx - fx * L * 0.6 - fz * L * 0.55, sy - fz * L * 0.6 + fx * L * 0.55);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  drawMinimap(canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const p = G.player;
    const range = 3600; // world units across
    const srcSize = range / SCALE;
    const [cx, cy] = this.toMap(p.pos.x, p.pos.z);
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#cbb488';
    ctx.fillRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.revealed, cx - srcSize / 2, cy - srcSize / 2, srcSize, srcSize, 0, 0, W, W);
    const k = W / range;
    const toScreen = (x, z) => [W / 2 + (x - p.pos.x) * k, W / 2 + (z - p.pos.z) * k];
    this.drawMarkers(ctx, toScreen, k, false);
    ctx.restore();
    ctx.strokeStyle = '#5a3d1a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#5a3d1a';
    ctx.font = 'bold 14px Georgia';
    ctx.fillText('N', W / 2 - 5, 16);
  }

  drawBig(canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    ctx.drawImage(this.revealed, 0, 0, W, W);
    const k = W / (2 * HALF);
    const toScreen = (x, z) => [(x + HALF) * k, (z + HALF) * k];
    this.drawMarkers(ctx, toScreen, k, true);
    ctx.strokeStyle = '#5a3d1a';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, W, W);
    const frac = this.revealedFraction();
    ctx.fillStyle = 'rgba(40,25,8,0.85)';
    ctx.font = 'bold 16px Georgia';
    ctx.fillText(`Charted: ${(frac * 100).toFixed(1)}% of the Archipelago`, 14, W - 14);
  }
}
