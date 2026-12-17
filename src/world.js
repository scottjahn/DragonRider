// Enormous procedural archipelago: terrain chunks, ocean, sky, clouds, settlements
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createNoise2D, fbm, ridged, mulberry32 } from './noise.js';
import { G } from './G.js';
import { buildHouse, buildArena, buildBeacon, buildNest, mat } from './models.js';

export const HALF = 10000; // world spans -10000..10000 (20 km across)
const nA = createNoise2D(1337), nB = createNoise2D(4242), nC = createNoise2D(777), nD = createNoise2D(99), nE = createNoise2D(2025);
const ss = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

export function heightAt(x, z) {
  let c = fbm(nA, x * 0.00012, z * 0.00012, 4);
  c += 0.45 * fbm(nD, x * 0.0006, z * 0.0006, 3);
  const r = Math.sqrt(x * x + z * z);
  c -= ss(0.7, 0.97, r / HALF) * 1.5;
  c += 0.75 * Math.max(0, 1 - r / 1500); // home isle
  const land = c - 0.16;
  let h;
  if (land <= 0) {
    h = land * 500;
    h = -90 * (1 - Math.exp(h / 90));
  } else {
    const k = ss(0.0, 0.3, land);
    const m = ridged(nB, x * 0.00045, z * 0.00045, 5);
    h = land * 260 + m * m * m * 900 * k + fbm(nC, x * 0.003, z * 0.003, 3) * 22 * ss(0, 0.06, land);
  }
  // flatten home plateau (village + arena)
  if (r < 520) h = h + (16 - h) * ss(520, 260, r);
  return h;
}

export function slopeAt(x, z) {
  const e = 4;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function groundAt(x, z) { return Math.max(0, heightAt(x, z)); }

export function isOcean(x, z, depth = -12) {
  return Math.abs(x) < HALF - 300 && Math.abs(z) < HALF - 300 && heightAt(x, z) < depth;
}

export function randomOceanPoint(cx, cz, radius, depth = -14, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (isOcean(x, z, depth)) return new THREE.Vector3(x, 0, z);
  }
  return null;
}

// shared terrain coloring (also used for the map)
export function terrainColor(h, slope, x, z, out) {
  const n = nE(x * 0.01, z * 0.01) * 0.5 + 0.5;
  let r, g, b;
  if (h < -1) { r = 0.55; g = 0.5; b = 0.38; }
  else if (h < 5) { r = 0.82; g = 0.74; b = 0.52; }
  else if (h < 240) {
    const t = Math.min(1, h / 240);
    r = 0.28 + 0.12 * t + n * 0.06; g = 0.48 - 0.08 * t + n * 0.08; b = 0.2 + 0.02 * t;
  } else if (h < 420) { r = 0.45; g = 0.42; b = 0.38; }
  else { r = 0.93; g = 0.95; b = 0.97; }
  if (slope > 0.75 && h > 5 && h < 440) { const k = Math.min(1, (slope - 0.75) * 2.5); r += (0.42 - r) * k; g += (0.39 - g) * k; b += (0.35 - b) * k; }
  out[0] = r; out[1] = g; out[2] = b;
  return out;
}

// ---------- terrain chunks ----------
const CHUNK = 400, SEG = 40, VIEW_R = 7;
const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });

let treeGeo = null;
function getTreeGeo() {
  if (treeGeo) return treeGeo;
  const parts = [];
  const add = (geo, color, y) => {
    geo = geo.toNonIndexed();
    geo.translate(0, y, 0);
    const c = new THREE.Color(color);
    const cols = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < cols.length; i += 3) { cols[i] = c.r; cols[i + 1] = c.g; cols[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.deleteAttribute('uv');
    parts.push(geo);
  };
  add(new THREE.CylinderGeometry(0.5, 0.8, 4, 5), 0x4a3020, 2);
  add(new THREE.ConeGeometry(4, 8, 7), 0x1f4a24, 7);
  add(new THREE.ConeGeometry(3, 6, 7), 0x285a2a, 11);
  treeGeo = mergeGeometries(parts);
  return treeGeo;
}
const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

function buildChunk(cx, cz) {
  const step = CHUNK / SEG, N = SEG + 1, NB = N + 2;
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const H = new Float32Array(NB * NB);
  for (let j = 0; j < NB; j++) for (let i = 0; i < NB; i++) H[j * NB + i] = heightAt(x0 + (i - 1) * step, z0 + (j - 1) * step);
  const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
  const c3 = [0, 0, 0];
  let minH = Infinity;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = (j * N + i) * 3;
      const h = H[(j + 1) * NB + i + 1];
      if (h < minH) minH = h;
      const hl = H[(j + 1) * NB + i], hr = H[(j + 1) * NB + i + 2], hd = H[j * NB + i + 1], hu = H[(j + 2) * NB + i + 1];
      let nx = (hl - hr) / (2 * step), ny = 1, nz = (hd - hu) / (2 * step);
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const x = x0 + i * step, z = z0 + j * step;
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
      terrainColor(h, Math.sqrt(1 - ny * ny) / ny, x, z, c3);
      col[k] = c3[0]; col[k + 1] = c3[1]; col[k + 2] = c3[2];
    }
  }
  const idx = new Uint32Array(SEG * SEG * 6);
  let p = 0;
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
    const a = j * N + i, b = (j + 1) * N + i, c = j * N + i + 1, d = (j + 1) * N + i + 1;
    idx[p++] = a; idx[p++] = b; idx[p++] = c;
    idx[p++] = c; idx[p++] = b; idx[p++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);

  // trees
  const rnd = mulberry32((cx * 73856093) ^ (cz * 19349663));
  const mats = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < 140; k++) {
    const x = x0 + rnd() * CHUNK, z = z0 + rnd() * CHUNK;
    const dens = nC(x * 0.0015, z * 0.0015);
    if (dens < 0.05) continue;
    const h = heightAt(x, z);
    if (h < 6 || h > 280) continue;
    if (Math.hypot(x, z) < 330) continue; // keep the village clear
    if (slopeAt(x, z) > 0.6) continue;
    const sc = 0.8 + rnd() * 0.9;
    q.setFromAxisAngle(up, rnd() * 6.28);
    m4.compose(t.set(x, h - 0.5, z), q, s.set(sc, sc * (0.9 + rnd() * 0.4), sc));
    mats.push(m4.clone());
  }
  if (mats.length) {
    const inst = new THREE.InstancedMesh(getTreeGeo(), treeMat, mats.length);
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.computeBoundingSphere();
    group.add(inst);
  }
  return group;
}

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map();
  }
  update(px, pz, budget = 2) {
    const ccx = Math.floor(px / CHUNK), ccz = Math.floor(pz / CHUNK);
    const want = [];
    for (let dz = -VIEW_R; dz <= VIEW_R; dz++) {
      for (let dx = -VIEW_R; dx <= VIEW_R; dx++) {
        if (dx * dx + dz * dz > VIEW_R * VIEW_R + 2) continue;
        const key = (ccx + dx) + ',' + (ccz + dz);
        if (!this.chunks.has(key)) want.push([dx * dx + dz * dz, ccx + dx, ccz + dz, key]);
      }
    }
    want.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(budget, want.length); i++) {
      const [, cx, cz, key] = want[i];
      const g = buildChunk(cx, cz);
      this.scene.add(g);
      this.chunks.set(key, { g, cx, cz });
    }
    const maxR = (VIEW_R + 2) * (VIEW_R + 2);
    for (const [key, c] of this.chunks) {
      const dx = c.cx - ccx, dz = c.cz - ccz;
      if (dx * dx + dz * dz > maxR) {
        this.scene.remove(c.g);
        c.g.traverse((o) => { if (o.geometry && o.geometry !== treeGeo) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
        this.chunks.delete(key);
      }
    }
    return want.length;
  }
}

// ---------- water ----------
function makeWaterNormal() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const hgt = new Float32Array(S * S);
  const waves = [];
  for (let i = 0; i < 14; i++) waves.push([Math.floor(Math.random() * 7) - 3 || 1, Math.floor(Math.random() * 7) - 3, Math.random() * 6.28, 1 / (1 + i * 0.4)]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let h = 0;
    for (const [kx, ky, ph, a] of waves) h += Math.sin(((kx * x + ky * y) / S) * Math.PI * 2 * 2 + ph) * a;
    hgt[y * S + x] = h;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = hgt[y * S + ((x + 1) % S)] - hgt[y * S + ((x - 1 + S) % S)];
    const dy = hgt[((y + 1) % S) * S + x] - hgt[((y - 1 + S) % S) * S + x];
    const nx = -dx * 0.5, ny = -dy * 0.5, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const k = (y * S + x) * 4;
    img.data[k] = (nx / l * 0.5 + 0.5) * 255;
    img.data[k + 1] = (ny / l * 0.5 + 0.5) * 255;
    img.data[k + 2] = (nz / l * 0.5 + 0.5) * 255;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Ocean {
  constructor(scene) {
    this.size = 16000;
    this.tiles = 320;
    this.tile = this.size / this.tiles;
    this.normal = makeWaterNormal();
    this.normal.repeat.set(this.tiles, this.tiles);
    const geo = new THREE.PlaneGeometry(this.size, this.size);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshPhongMaterial({
      color: 0x1b5a7c, specular: 0x3d5a6e, shininess: 35,
      normalMap: this.normal, normalScale: new THREE.Vector2(0.35, 0.35),
      transparent: true, opacity: 0.86,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }
  update(dt, px, pz) {
    this.mesh.position.x = Math.round(px / this.tile) * this.tile;
    this.mesh.position.z = Math.round(pz / this.tile) * this.tile;
    this.normal.offset.x += dt * 0.02;
    this.normal.offset.y += dt * 0.013;
  }
}

// ---------- sky & clouds ----------
export function buildSky(scene, fogColor) {
  const geo = new THREE.SphereGeometry(9000, 24, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x2f6fb8) }, horizon: { value: new THREE.Color(fogColor) }, sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0); c += vec3(1.0,0.9,0.7) * (pow(s, 400.0) * 2.0 + pow(s, 8.0) * 0.25);
        if (vDir.y < 0.0) c = horizon; gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(geo, m);
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}

export class Clouds {
  constructor(scene) {
    this.list = [];
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92 });
    const g = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 70; i++) {
      const c = new THREE.Group();
      const n = 4 + Math.floor(Math.random() * 5);
      for (let k = 0; k < n; k++) {
        const p = new THREE.Mesh(g, m);
        const s = 40 + Math.random() * 60;
        p.scale.set(s * 1.4, s * 0.6, s);
        p.position.set((Math.random() - 0.5) * 220, Math.random() * 30, (Math.random() - 0.5) * 120);
        c.add(p);
      }
      c.position.set((Math.random() - 0.5) * 10000, 650 + Math.random() * 400, (Math.random() - 0.5) * 10000);
      scene.add(c);
      this.list.push(c);
    }
  }
  update(dt, px, pz) {
    const R = 5000;
    for (const c of this.list) {
      c.position.x += dt * 6;
      if (c.position.x - px > R) c.position.x -= 2 * R;
      if (c.position.x - px < -R) c.position.x += 2 * R;
      if (c.position.z - pz > R) c.position.z -= 2 * R;
      if (c.position.z - pz < -R) c.position.z += 2 * R;
    }
  }
}

// ---------- settlements and points of interest ----------
function findSpot(rnd, test, tries = 4000) {
  for (let i = 0; i < tries; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 1200), z = (rnd() * 2 - 1) * (HALF - 1200);
    if (test(x, z)) return new THREE.Vector3(x, heightAt(x, z), z);
  }
  return null;
}

function placeOnGround(obj, x, z, scene, yOff = 0) {
  obj.position.set(x, heightAt(x, z) + yOff, z);
  scene.add(obj);
  return obj;
}

export function buildSettlements(scene) {
  const rnd = mulberry32(90210);
  const sites = G.sites;
  // Home isle village "Havenhold"
  sites.home = new THREE.Vector3(-90, heightAt(-90, 0), 0);
  const hall = buildHouse(26, 44, 14, 0x5c2a18);
  hall.scale.set(1.3, 1.3, 1.3);
  placeOnGround(hall, -90, 0, scene);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2, r = 110 + (i % 3) * 45;
    const x = -60 + Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - 150, z - 60) < 90) continue;
    const h = buildHouse(10 + rnd() * 6, 14 + rnd() * 6, 6 + rnd() * 3, [0x7a3b22, 0x5a6a2a, 0x3a4a6a][i % 3]);
    h.rotation.y = -a + Math.PI / 2;
    placeOnGround(h, x, z, scene);
  }
  sites.homePad = new THREE.Vector3(-30, heightAt(-30, -60), -60);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 2, 16), mat(0x6c6a64));
  placeOnGround(pad, sites.homePad.x, sites.homePad.z, scene, 0.5);
  pad.receiveShadow = true;
  sites.arena = new THREE.Vector3(150, heightAt(150, 60), 60);
  placeOnGround(buildArena(60), 150, 60, scene, 1);
  sites.towers = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    sites.towers.push(new THREE.Vector3(Math.cos(a) * 330, 0, Math.sin(a) * 330));
  }

  // other allied villages on coasts
  const villageNames = ['Stormwatch', 'Frostfjord', 'Emberhollow', 'Gullrock', 'Mistvale', 'Thornhaven'];
  for (let v = 0; v < villageNames.length; v++) {
    const spot = findSpot(rnd, (x, z) => {
      const h = heightAt(x, z);
      if (h < 6 || h > 45 || slopeAt(x, z) > 0.25) return false;
      if (Math.hypot(x, z) < 2500) return false;
      if (heightAt(x + 300, z) > 0 && heightAt(x - 300, z) > 0 && heightAt(x, z + 300) > 0 && heightAt(x, z - 300) > 0) return false; // must be coastal
      return sites.villages.every((o) => Math.hypot(o.pos.x - x, o.pos.z - z) > 3500);
    });
    if (!spot) continue;
    const village = { name: villageNames[v], pos: spot, towers: [] };
    for (let i = 0; i < 8; i++) {
      const a = rnd() * Math.PI * 2, r = 20 + rnd() * 70;
      const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r;
      if (heightAt(x, z) < 3) continue;
      const h = buildHouse(9 + rnd() * 5, 13 + rnd() * 5, 6 + rnd() * 2, [0x7a3b22, 0x5a6a2a, 0x3a4a6a][i % 3]);
      h.rotation.y = rnd() * 6.28;
      placeOnGround(h, x, z, scene);
    }
    for (let i = 0; i < 2; i++) {
      const a = rnd() * 6.28;
      const x = spot.x + Math.cos(a) * 90, z = spot.z + Math.sin(a) * 90;
      village.towers.push(new THREE.Vector3(x, 0, z));
    }
    sites.villages.push(village);
  }

  // race beacons
  const raceNames = ['Havenhold Sprint', 'Sea-Stack Slalom', 'Highpeak Run', 'Fjord Dash', 'Cloudbreak Circuit'];
  const near = new THREE.Vector3(520, 0, -650);
  for (let i = 0; i < raceNames.length; i++) {
    let spot;
    if (i === 0) {
      spot = findSpot(rnd, (x, z) => { const h = heightAt(x, z); return h > 8 && h < 120 && Math.hypot(x - near.x, z - near.z) < 600 && Math.hypot(x, z) > 450; }, 20000) || new THREE.Vector3(500, heightAt(500, -600), -600);
      spot = new THREE.Vector3(spot.x, heightAt(spot.x, spot.z), spot.z);
    } else {
      spot = findSpot(rnd, (x, z) => {
        const h = heightAt(x, z);
        if (h < 8 || h > 300) return false;
        const d = Math.hypot(x, z);
        if (d < 1500 || d > 8000) return false;
        return sites.races.every((o) => Math.hypot(o.pos.x - x, o.pos.z - z) > 2500);
      });
    }
    if (!spot) continue;
    const b = buildBeacon();
    placeOnGround(b, spot.x, spot.z, scene);
    sites.races.push({ name: raceNames[i], pos: spot, mesh: b, best: null });
  }

  // wild dragon nests in the mountains
  for (let i = 0; i < 7; i++) {
    const spot = findSpot(rnd, (x, z) => {
      const h = heightAt(x, z);
      if (h < 160 || h > 600) return false;
      const d = Math.hypot(x, z);
      if (d < 1200) return false;
      return sites.nests.every((o) => Math.hypot(o.pos.x - x, o.pos.z - z) > 2200);
    });
    if (!spot) continue;
    placeOnGround(buildNest(), spot.x, spot.z, scene, -1);
    sites.nests.push({ pos: spot, dragons: [], timer: 0 });
  }
}
