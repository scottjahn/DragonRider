// Procedural low-poly models: dragons, ships, carriers, turrets, buildings
import * as THREE from 'three';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts, (k, v) => (v && v.isTexture ? v.uuid : v));
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}

function M(geo, material, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ---------- procedural textures ----------
const texCache = new Map();
export function woodTexture(base = '#6b4a2b', planks = 8, vertical = false) {
  const key = base + planks + vertical;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  const ph = 128 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = Math.random() * 30 - 15;
    g.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 230 : 0},${shade > 0 ? 200 : 0},${Math.abs(shade) / 160})`;
    g.fillRect(0, i * ph, 128, ph);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, i * ph, 128, 1.5);
    const off = Math.random() * 128;
    g.fillRect(off, i * ph, 1.5, ph);
    for (let k = 0; k < 6; k++) {
      g.fillStyle = 'rgba(40,20,5,0.12)';
      g.fillRect(Math.random() * 128, i * ph + Math.random() * ph, 20 + Math.random() * 30, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (vertical) t.rotation = Math.PI / 2;
  texCache.set(key, t);
  return t;
}

function sailTexture(bg, emblem) {
  const key = 'sail' + bg + emblem;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 1;
  for (let i = 0; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); }
  g.strokeStyle = emblem; g.fillStyle = emblem; g.lineWidth = 7;
  if (emblem === '#111111') {
    // hunter mark: a snapping trap / crossed spears
    g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); g.stroke();
    g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); g.lineWidth = 6; g.stroke();
    for (let a = 0; a < 8; a++) {
      const x = 64 + Math.cos(a * Math.PI / 4) * 22, y = 64 + Math.sin(a * Math.PI / 4) * 22;
      g.beginPath(); g.moveTo(x, y); g.lineTo(64 + Math.cos(a * Math.PI / 4) * 32, 64 + Math.sin(a * Math.PI / 4) * 32); g.lineWidth = 4; g.stroke();
    }
  } else {
    // ally mark: a dragon wing crest
    g.beginPath(); g.moveTo(64, 26); g.lineTo(100, 70); g.lineTo(80, 64); g.lineTo(64, 100); g.lineTo(48, 64); g.lineTo(28, 70); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

function targetTexture() {
  if (texCache.has('target')) return texCache.get('target');
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const cols = ['#c0392b', '#f5f0e1'];
  for (let i = 6; i > 0; i--) {
    g.fillStyle = cols[i % 2];
    g.beginPath(); g.arc(64, 64, i * 10.5, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('target', t);
  return t;
}

// ---------- dragons ----------
let wingGeoCache = null;
function wingGeometry() {
  if (wingGeoCache) return wingGeoCache;
  const pts = [[0, 1.0], [1.8, 1.7], [3.6, 1.5], [5.6, 0.5], [4.5, -0.2], [3.7, -1.0], [2.8, -0.5], [1.8, -1.4], [0.9, -0.8], [0, -1.6]];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const L = new THREE.ShapeGeometry(shape);
  L.rotateX(Math.PI / 2); // chord (shape y) -> +z
  const R = L.clone();
  R.scale(-1, 1, 1);
  wingGeoCache = { L, R };
  return wingGeoCache;
}

const sphere = new THREE.SphereGeometry(1, 10, 8);
const cone = new THREE.ConeGeometry(1, 1, 6);

export function buildDragon(spec, opts = {}) {
  const S = spec.shape || {};
  const unique = !!opts.unique;
  const mk = (c, o = {}) => (unique ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.05, flatShading: true, ...o }) : mat(c, o));
  const bodyMat = mk(spec.color);
  const bellyMat = mk(spec.belly);
  const accMat = mk(spec.accent, { emissive: spec.accent, emissiveIntensity: 0.6 });
  const wingMat = mk(spec.wing, { side: THREE.DoubleSide });
  const hornMat = mk(spec.id === 'mother' ? 0x8fa3ad : 0xd9cfb8);
  const materials = [bodyMat, bellyMat, accMat, wingMat, hornMat];

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bl = S.body ?? 1, gi = S.girth ?? 1, nl = S.neck ?? 1, hs = S.head ?? 1;

  const torso = M(sphere, bodyMat, 0, 0, 0, body);
  torso.scale.set(1.0 * gi, 0.85 * gi, 2.3 * bl);
  const belly = M(sphere, bellyMat, 0, -0.28 * gi, 0.15, body);
  belly.scale.set(0.82 * gi, 0.6 * gi, 2.0 * bl);

  // neck
  const neckLen = 2.4 * nl;
  const neck = M(new THREE.CylinderGeometry(0.42 * gi, 0.72 * gi, neckLen, 7), bodyMat, 0, 0.3 + 0.62 * nl, 2.0 * bl + 1.02 * nl, body);
  neck.rotation.x = Math.PI / 2 - 0.55;

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.42 + 1.25 * nl, 2.1 * bl + 2.04 * nl);
  head.scale.setScalar(hs);
  body.add(head);
  const skull = M(sphere, bodyMat, 0, 0, 0.15, head);
  skull.scale.set(0.72, 0.58, 0.9);
  const snout = M(new THREE.CylinderGeometry(0.28, 0.55, 1.45, 6), bodyMat, 0, -0.08, 1.05, head);
  snout.rotation.x = Math.PI / 2;
  const jaw = M(new THREE.BoxGeometry(0.62, 0.16, 1.25), bellyMat, 0, -0.36, 0.85, head);
  for (const sx of [-1, 1]) {
    const eye = M(sphere, accMat, sx * 0.4, 0.14, 0.55, head, false);
    eye.scale.setScalar(0.14);
  }
  if (S.ears) {
    for (const sx of [-1, 1]) {
      const ear = M(cone, bodyMat, sx * 0.42, 0.42, -0.25, head);
      ear.scale.set(0.22, 0.9, 0.12);
      ear.rotation.set(-0.9, 0, sx * -0.5);
      const ear2 = M(cone, bodyMat, sx * 0.3, 0.32, -0.45, head);
      ear2.scale.set(0.15, 0.6, 0.1);
      ear2.rotation.set(-1.1, 0, sx * -0.3);
    }
  }
  const horns = S.horns || 0;
  for (let i = 0; i < horns; i++) {
    const sx = i % 2 === 0 ? 1 : -1;
    const row = Math.floor(i / 2);
    const h = M(cone, hornMat, sx * (0.32 + row * 0.08), 0.35 - row * 0.05, -0.25 - row * 0.28, head);
    const len = (spec.id === 'mother' ? 1.6 : 0.8) * (1 - row * 0.12);
    h.scale.set(0.12 + 0.03 * (spec.id === 'mother'), len, 0.12 + 0.03 * (spec.id === 'mother'));
    h.rotation.set(-1.0 - row * 0.15, 0, sx * -(0.35 + row * 0.15));
  }
  if (S.tusks) {
    for (const sx of [-1, 1]) {
      const t = M(cone, hornMat, sx * 0.38, -0.45, 1.3, head);
      t.scale.set(0.12, 1.4, 0.12);
      t.rotation.set(1.9, 0, sx * 0.25);
    }
  }
  if (S.crown) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.2;
      const c2 = M(cone, accMat, Math.sin(a) * 0.55, 0.5, -0.1 - Math.cos(a) * 0.25, head);
      c2.scale.set(0.1, 0.9, 0.1);
      c2.rotation.set(-0.5, 0, -a * 0.6);
    }
  }
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.2, 2.0);
  head.add(mouth);

  // wings
  const ws = S.wing ?? 1;
  const wg = wingGeometry();
  const wingL = new THREE.Group();
  wingL.position.set(0.7 * gi, 0.45 * gi, 0.55);
  const wingR = new THREE.Group();
  wingR.position.set(-0.7 * gi, 0.45 * gi, 0.55);
  body.add(wingL, wingR);
  const wl = M(wg.L, wingMat, 0, 0, 0, wingL); wl.scale.setScalar(ws);
  const wr = M(wg.R, wingMat, 0, 0, 0, wingR); wr.scale.setScalar(ws);
  const boneGeo = new THREE.CylinderGeometry(0.08, 0.16, 5.6, 5);
  for (const [grp, sx] of [[wingL, 1], [wingR, -1]]) {
    const bone = M(boneGeo, bodyMat, sx * 2.8 * ws, 0.05, 1.2 * ws, grp);
    bone.rotation.z = sx * -Math.PI / 2;
    bone.rotation.y = sx * 0.1;
    bone.scale.y = ws;
  }
  let wingL2 = null, wingR2 = null;
  if (S.fourWings) {
    wingL2 = new THREE.Group(); wingL2.position.set(0.6 * gi, 0.35, -1.0);
    wingR2 = new THREE.Group(); wingR2.position.set(-0.6 * gi, 0.35, -1.0);
    body.add(wingL2, wingR2);
    M(wg.L, wingMat, 0, 0, 0, wingL2).scale.setScalar(ws * 0.7);
    M(wg.R, wingMat, 0, 0, 0, wingR2).scale.setScalar(ws * 0.7);
  }

  // tail
  const tail = [];
  const tl = S.tail ?? 1;
  let parent = body;
  let r0 = 0.6 * gi;
  const segN = 6;
  for (let i = 0; i < segN; i++) {
    const seg = new THREE.Group();
    const len = 1.05 * tl;
    seg.position.set(0, i === 0 ? 0.1 : 0, i === 0 ? -2.0 * bl : -len);
    parent.add(seg);
    const r1 = r0 * 0.72;
    const piece = M(new THREE.CylinderGeometry(r1, r0, len, 6), bodyMat, 0, 0, -len / 2, seg);
    piece.rotation.x = -Math.PI / 2;
    if (S.spikes && i < 4) {
      const sp = M(cone, accMat, 0, r0 * 0.9, -len / 2, seg);
      sp.scale.set(0.1, 0.45 * (1 - i * 0.15), 0.25);
      sp.rotation.x = -0.4;
    }
    tail.push(seg);
    parent = seg;
    r0 = r1;
  }
  const last = tail[tail.length - 1];
  if (S.tailFins) {
    for (const sx of [-1, 1]) {
      const fin = M(wg.L, wingMat, 0, 0, -0.9, last);
      fin.scale.set(sx * 0.28, 1, 0.28);
      fin.rotation.y = Math.PI;
    }
  } else {
    const tip = M(cone, accMat, 0, 0, -1.4, last);
    tip.scale.set(0.3, 0.9, 0.15);
    tip.rotation.x = -Math.PI / 2;
  }

  // back spikes / plates
  if (S.spikes || S.ears) {
    for (let i = 0; i < 6; i++) {
      const z = 1.6 * bl - i * 0.65 * bl;
      const sp = M(cone, S.ears ? bodyMat : accMat, 0, 0.78 * gi, z, body);
      sp.scale.set(0.12, 0.5 * (S.ears ? 0.6 : 1), 0.3);
      sp.rotation.x = -0.5;
    }
  }

  // legs
  const legGeo = new THREE.CylinderGeometry(0.17, 0.26, 1.2, 5);
  const legs = [];
  for (const sx of [-1, 1]) {
    for (const sz of [1.2, -1.1]) {
      const leg = M(legGeo, bodyMat, sx * 0.6 * gi, -0.75 * gi, sz * bl, body);
      leg.rotation.x = 0.6;
      legs.push(leg);
    }
  }

  // rider
  let rider = null;
  if (opts.rider) {
    rider = new THREE.Group();
    rider.position.set(0, 0.82 * gi, 0.9);
    body.add(rider);
    M(new THREE.BoxGeometry(0.9, 0.22, 1.1), mat(0x5a3a1e), 0, 0, 0, rider);
    M(new THREE.BoxGeometry(0.5, 0.7, 0.35), mat(opts.riderColor ?? 0x3a5a8a), 0, 0.48, 0, rider);
    M(sphere, mat(0xe0b08a), 0, 1.02, 0.02, rider).scale.setScalar(0.21);
    const helm = M(new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(opts.helmColor ?? 0x8a8f96, { metalness: 0.5 }), 0, 1.08, 0.02, rider);
    helm.scale.setScalar(0.24);
    for (const sx of [-1, 1]) {
      const h = M(cone, mat(0xeee6d0), sx * 0.24, 1.25, 0, rider);
      h.scale.set(0.05, 0.25, 0.05);
      h.rotation.z = sx * -0.7;
    }
  }

  root.scale.setScalar(spec.scale);
  return { root, body, head, wingL, wingR, wingL2, wingR2, tail, mouth, rider, legs, materials, phase: Math.random() * 6 };
}

// state: { flap: 0..1, tuck: 0..1, folded: bool, turn: -1..1 }
export function animateDragon(m, dt, state) {
  m.phase += dt * (2.2 + 7 * state.flap);
  const amp = state.folded ? 0 : 0.12 + 0.7 * state.flap;
  const a = Math.sin(m.phase) * amp;
  const sweep = state.folded ? 1.35 : state.tuck * 0.55;
  const lift = state.folded ? 0.5 : 0;
  m.wingL.rotation.set(0, sweep, a + lift);
  m.wingR.rotation.set(0, -sweep, -a - lift);
  if (m.wingL2) {
    const a2 = Math.sin(m.phase - 1.2) * amp;
    m.wingL2.rotation.set(0, sweep + 0.4, a2 + lift);
    m.wingR2.rotation.set(0, -sweep - 0.4, -a2 - lift);
  }
  for (let i = 0; i < m.tail.length; i++) {
    m.tail[i].rotation.y = Math.sin(m.phase * 0.35 + i * 0.7) * 0.07 + (state.turn || 0) * 0.08;
    m.tail[i].rotation.x = Math.sin(m.phase * 0.5 + i) * 0.03;
  }
  m.body.position.y = state.folded ? 0 : -a * 0.25;
  for (const leg of m.legs) leg.rotation.x = state.folded ? 0.05 : 0.9;
}

// ---------- ships ----------
function taperedHull(w, h, L, sheer = 0.35, bow = 0.92) {
  const g = new THREE.BoxGeometry(w, h, L, 2, 2, 14);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i);
    const z = pos.getZ(i);
    const t = z / (L / 2);
    let f = 1;
    if (t > 0.35) f = 1 - Math.pow((t - 0.35) / 0.65, 1.6) * bow;
    if (t < -0.75) f = 0.82 + ((t + 1) / 0.25) * 0.18;
    if (y < 0) x *= 0.55;
    x *= f;
    if (y > 0) y += Math.pow(Math.abs(t), 3) * h * sheer;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export const SHIP_TYPES = {
  raider: { name: 'Hunter Raider', length: 30, width: 8, height: 7, draft: 3, hp: 280, speed: 14, nets: 1, ballistae: 0, masts: 1, gold: 40, xp: 70, faction: 'enemy', turn: 0.35 },
  warship: { name: 'Hunter Warship', length: 46, width: 12, height: 9, draft: 4, hp: 700, speed: 10, nets: 2, ballistae: 1, masts: 2, gold: 90, xp: 160, faction: 'enemy', turn: 0.25 },
  flagship: { name: 'Hunter Dreadnought', length: 70, width: 17, height: 12, draft: 5, hp: 1700, speed: 8, nets: 4, ballistae: 2, masts: 3, gold: 260, xp: 420, faction: 'enemy', turn: 0.16 },
  carrier: { name: 'Dragon Carrier', length: 160, width: 44, height: 18, draft: 7, hp: 8000, speed: 11, nets: 0, ballistae: 0, masts: 0, faction: 'ally', carrier: true, turn: 0.08 },
};

export function buildShip(T) {
  const root = new THREE.Group();
  const deckY = T.height - T.draft;
  const ally = T.faction === 'ally';
  const hullMat = mat(0xffffff, { map: woodTexture(ally ? '#7a5634' : '#4a3020', 10) });
  const darkWood = mat(ally ? 0x4d331c : 0x2b1a0e);
  const hull = M(taperedHull(T.width, T.height, T.length, T.carrier ? 0.05 : 0.35, T.carrier ? 0.7 : 0.92), hullMat, 0, T.height / 2 - T.draft, 0, root);
  hull.receiveShadow = true;
  const weapons = [];

  if (!T.carrier) {
    // deck and castle
    const deck = M(new THREE.BoxGeometry(T.width * 0.8, 0.3, T.length * 0.62), mat(0xffffff, { map: woodTexture('#8a6a45', 12) }), 0, deckY + 0.1, -T.length * 0.04, root);
    deck.receiveShadow = true;
    M(new THREE.BoxGeometry(T.width * 0.82, 3.2, T.length * 0.16), hullMat, 0, deckY + 1.6, -T.length * 0.38, root);
    M(new THREE.BoxGeometry(T.width * 0.86, 0.5, T.length * 0.17), darkWood, 0, deckY + 3.3, -T.length * 0.38, root);
    const sprit = M(new THREE.CylinderGeometry(0.25, 0.4, T.length * 0.3, 5), darkWood, 0, deckY + 2.5, T.length * 0.55, root);
    sprit.rotation.x = Math.PI / 2 - 0.3;
    // masts and sails
    const mastH = T.length * 0.75;
    const sailMat = mat(0xffffff, { map: sailTexture(ally ? '#e8e2d0' : '#6e1414', ally ? '#2a5aa0' : '#111111'), side: THREE.DoubleSide });
    for (let i = 0; i < T.masts; i++) {
      const z = T.masts === 1 ? T.length * 0.05 : T.length * (0.25 - i * (0.5 / (T.masts - 1)));
      M(new THREE.CylinderGeometry(0.35, 0.55, mastH, 6), darkWood, 0, deckY + mastH / 2, z, root);
      const yard = M(new THREE.CylinderGeometry(0.2, 0.2, T.width * 1.4, 5), darkWood, 0, deckY + mastH * 0.85, z + 0.4, root);
      yard.rotation.z = Math.PI / 2;
      const sg = new THREE.PlaneGeometry(T.width * 1.3, mastH * 0.55, 6, 4);
      const sp = sg.attributes.position;
      for (let k = 0; k < sp.count; k++) {
        const u = sp.getX(k) / (T.width * 0.65);
        const v = sp.getY(k) / (mastH * 0.275);
        sp.setZ(k, (1 - u * u) * (1 - v * v * 0.5) * T.width * 0.18);
      }
      sg.computeVertexNormals();
      M(sg, sailMat, 0, deckY + mastH * 0.56, z + 0.6, root);
      const flag = M(new THREE.PlaneGeometry(3, 1.6), mat(ally ? 0x2a5aa0 : 0x111111, { side: THREE.DoubleSide }), 0, deckY + mastH + 0.8, z - 1.5, root);
      flag.rotation.y = Math.PI / 2;
    }
    // shields along the rail
    const shieldMat = mat(ally ? 0x2a5aa0 : 0x7a1010);
    const shGeo = new THREE.CylinderGeometry(0.9, 0.9, 0.2, 8);
    for (let z = -T.length * 0.3; z < T.length * 0.3; z += 3.5) {
      for (const sx of [-1, 1]) {
        const s = M(shGeo, shieldMat, sx * T.width * 0.5, deckY - 0.3, z, root, false);
        s.rotation.z = Math.PI / 2;
      }
    }
    // weapons
    const nets = T.nets, bal = T.ballistae;
    const slots = nets + bal;
    for (let i = 0; i < slots; i++) {
      const z = T.length * (0.32 - (i + 0.5) * (0.62 / slots));
      const x = slots === 1 ? 0 : (i % 2 === 0 ? 1 : -1) * T.width * 0.22;
      const isNet = i < nets;
      const base = new THREE.Group();
      base.position.set(x, deckY + 0.2, z);
      root.add(base);
      M(new THREE.CylinderGeometry(0.9, 1.1, 1.2, 7), darkWood, 0, 0.6, 0, base);
      const head = new THREE.Group();
      head.position.y = 1.6;
      base.add(head);
      if (isNet) {
        const barrel = M(new THREE.CylinderGeometry(0.55, 0.7, 3.2, 8), mat(0x3a3a3a, { metalness: 0.6 }), 0, 0.3, 0.8, head);
        barrel.rotation.x = Math.PI / 2 - 0.35;
        M(sphere, mat(0xb8a27a), 0, 0.2, -0.9, head).scale.set(0.8, 0.6, 0.8);
      } else {
        M(new THREE.BoxGeometry(0.6, 0.6, 3.6), darkWood, 0, 0.3, 0.6, head);
        const arms = M(new THREE.BoxGeometry(4.2, 0.3, 0.3), darkWood, 0, 0.4, 1.8, head);
        arms.rotation.y = 0.05;
        const bolt = M(new THREE.CylinderGeometry(0.1, 0.1, 3.5, 4), mat(0x777777, { metalness: 0.6 }), 0, 0.7, 1.0, head);
        bolt.rotation.x = Math.PI / 2;
      }
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.6, 2.4);
      head.add(muzzle);
      weapons.push({ type: isNet ? 'net' : 'bolt', head, muzzle });
    }
  } else {
    // carrier: huge flat flight deck
    const dc = document.createElement('canvas');
    dc.width = 256; dc.height = 1024;
    const g = dc.getContext('2d');
    g.drawImage(woodTexture('#9a7a52', 16).image, 0, 0, 256, 1024);
    g.drawImage(woodTexture('#8c6c46', 16).image, 0, 0, 256, 512);
    g.fillStyle = 'rgba(240,230,200,0.75)';
    for (let y = 40; y < 1000; y += 70) g.fillRect(122, y, 12, 40);
    g.fillRect(20, 0, 6, 1024); g.fillRect(230, 0, 6, 1024);
    g.strokeStyle = 'rgba(240,230,200,0.8)'; g.lineWidth = 6;
    g.beginPath(); g.arc(128, 760, 70, 0, Math.PI * 2); g.stroke();
    const dtex = new THREE.CanvasTexture(dc);
    dtex.colorSpace = THREE.SRGBColorSpace;
    const deck = M(new THREE.BoxGeometry(T.width * 0.92, 0.6, T.length * 0.9), [
      darkWood, darkWood, mat(0xffffff, { map: dtex }), darkWood, darkWood, darkWood,
    ], 0, deckY + 0.3, -T.length * 0.02, root);
    deck.receiveShadow = true;
    // island tower
    M(new THREE.BoxGeometry(7, 20, 32), hullMat, T.width * 0.4, deckY + 10, T.length * 0.12, root);
    M(new THREE.BoxGeometry(8, 1, 34), darkWood, T.width * 0.4, deckY + 20.5, T.length * 0.12, root);
    M(new THREE.CylinderGeometry(0.5, 0.7, 30, 6), darkWood, T.width * 0.4, deckY + 35, T.length * 0.12, root);
    const flag = M(new THREE.PlaneGeometry(8, 4), mat(0x2a5aa0, { side: THREE.DoubleSide }), T.width * 0.4, deckY + 46, T.length * 0.12 - 4, root);
    flag.rotation.y = Math.PI / 2;
    // dragon stalls along the port side
    const stallMat = mat(0x5e4024);
    for (let i = 0; i < 4; i++) {
      const z = -T.length * 0.3 + i * 22;
      const arch = M(new THREE.CylinderGeometry(6, 6, 14, 10, 1, true, 0, Math.PI), stallMat, -T.width * 0.36, deckY, z, root);
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.material = mat(0x5e4024, { side: THREE.DoubleSide });
    }
    // shields on hull
    const shieldMat = mat(0x2a5aa0), shieldMat2 = mat(0xd4c27a);
    const shGeo = new THREE.CylinderGeometry(1.8, 1.8, 0.3, 10);
    let k = 0;
    for (let z = -T.length * 0.4; z < T.length * 0.35; z += 6) {
      for (const sx of [-1, 1]) {
        const s = M(shGeo, k++ % 2 ? shieldMat : shieldMat2, sx * T.width * 0.5, deckY - 2, z, root, false);
        s.rotation.z = Math.PI / 2;
      }
    }
    // deck turrets (4 corners)
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const t = buildTurret({ small: true });
      t.root.position.set(x * T.width * 0.36, deckY + 0.6, z * T.length * 0.4);
      root.add(t.root);
      weapons.push({ type: 'cannon', head: t.head, muzzle: t.muzzle });
    }
  }
  return { root, weapons, deckY };
}

// ---------- turrets & buildings ----------
export function buildTurret(opts = {}) {
  const root = new THREE.Group();
  const stone = mat(0x8a8a86);
  const wood = mat(0x5a3a1e);
  let top = 0;
  if (opts.floating) {
    M(new THREE.BoxGeometry(11, 1.4, 11), mat(0xffffff, { map: woodTexture('#6b4a2b', 6) }), 0, 0.3, 0, root);
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) M(new THREE.CylinderGeometry(1.2, 1.2, 2, 8), wood, x * 4.5, -0.2, z * 4.5, root);
    top = 1;
  }
  if (opts.tower) {
    M(new THREE.CylinderGeometry(3.4, 4.2, 16, 8), stone, 0, 8, 0, root);
    M(new THREE.CylinderGeometry(4.4, 4.4, 1.2, 8), mat(0x6f6f6a), 0, 16.4, 0, root);
    top = 17;
  } else if (!opts.small) {
    M(new THREE.CylinderGeometry(2.6, 3.4, 4, 8), stone, 0, top + 2, 0, root);
    top += 4;
  }
  const head = new THREE.Group();
  head.position.y = top + 0.4;
  root.add(head);
  M(new THREE.BoxGeometry(2.8, 0.6, 2.8), wood, 0, 0, 0, head);
  M(new THREE.BoxGeometry(0.8, 1.6, 4.2), wood, 0, 1.0, 0.6, head);
  M(new THREE.BoxGeometry(5.5, 0.35, 0.35), wood, 0, 1.6, 2.4, head);
  const bolt = M(new THREE.CylinderGeometry(0.14, 0.14, 4.5, 5), mat(0x6c6c6c, { metalness: 0.6 }), 0, 1.9, 1.2, head);
  bolt.rotation.x = Math.PI / 2;
  const banner = M(new THREE.PlaneGeometry(1.4, 2.2), mat(0x2a5aa0, { side: THREE.DoubleSide }), 0, 3.2, -1.2, head);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 1.9, 3.6);
  head.add(muzzle);
  if (opts.small) root.scale.setScalar(1.6);
  return { root, head, muzzle, banner };
}

export function buildHouse(w, d, h, roofColor = 0x7a3b22) {
  const root = new THREE.Group();
  const walls = M(new THREE.BoxGeometry(w, h, d), mat(0xffffff, { map: woodTexture('#7a5a38', 6) }), 0, h / 2, 0, root);
  walls.receiveShadow = true;
  const r = w * 0.62;
  const roof = M(new THREE.CylinderGeometry(r, r, d * 1.1, 3), mat(roofColor), 0, h + r * 0.5 - 0.2, 0, root);
  roof.rotation.x = -Math.PI / 2;
  roof.scale.set(1, 1, 0.75);
  // dragon-head gable carvings
  for (const sz of [-1, 1]) {
    const c = M(cone, mat(0x3a2412), 0, h + r * 1.2, sz * d * 0.55, root);
    c.scale.set(0.3, 1.6, 0.3);
    c.rotation.x = sz * 0.5;
  }
  M(new THREE.BoxGeometry(w * 0.25, h * 0.55, 0.2), mat(0x2a1a0c), 0, h * 0.28, d / 2 + 0.05, root);
  return root;
}

export function buildArena(radius) {
  const root = new THREE.Group();
  const floor = M(new THREE.CylinderGeometry(radius, radius + 4, 3, 24), mat(0x8f8a7e), 0, 0, 0, root);
  floor.receiveShadow = true;
  const pillar = new THREE.CylinderGeometry(1.6, 2, 26, 6);
  const stone = mat(0x7d7a72);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    M(pillar, stone, Math.cos(a) * radius, 13, Math.sin(a) * radius, root);
  }
  // overhead chain dome bars
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const bar = M(new THREE.TorusGeometry(radius, 0.5, 4, 24, Math.PI), mat(0x444444, { metalness: 0.6 }), 0, 26, 0, root);
    bar.rotation.y = a;
  }
  return root;
}

export function buildBeacon(color = 0xffd34d) {
  const root = new THREE.Group();
  M(new THREE.CylinderGeometry(6, 8, 4, 8), mat(0x777770), 0, 2, 0, root);
  const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 500, 10, 1, true), beamMat);
  beam.position.y = 250;
  root.add(beam);
  const flag = M(new THREE.PlaneGeometry(5, 3), mat(color, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.4 }), 2.5, 12, 0, root);
  M(new THREE.CylinderGeometry(0.25, 0.25, 14, 5), mat(0x4a2e18), 0, 7, 0, root);
  return root;
}

export function buildNest() {
  const root = new THREE.Group();
  const rock = new THREE.DodecahedronGeometry(1, 0);
  const rm = mat(0x4b4540);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = M(rock, rm, Math.cos(a) * 18, 3, Math.sin(a) * 18, root);
    r.scale.set(6 + Math.random() * 4, 5 + Math.random() * 6, 6 + Math.random() * 4);
    r.rotation.set(Math.random(), Math.random(), Math.random());
  }
  const bone = mat(0xe8e0c8);
  for (let i = 0; i < 8; i++) {
    const b = M(new THREE.CylinderGeometry(0.4, 0.4, 7, 4), bone, Math.random() * 16 - 8, 1, Math.random() * 16 - 8, root);
    b.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    const egg = M(sphere, mat([0x9b5cff, 0xffa020, 0xb6ff3a][i], { emissive: [0x9b5cff, 0xffa020, 0xb6ff3a][i], emissiveIntensity: 0.3 }), i * 3 - 3, 2, 0, root);
    egg.scale.set(1.4, 2, 1.4);
  }
  return root;
}

export function buildTarget() {
  const root = new THREE.Group();
  const disc = M(new THREE.CylinderGeometry(5, 5, 0.8, 20), [mat(0x6b4a2b), mat(0xffffff, { map: targetTexture() }), mat(0xffffff, { map: targetTexture() })], 0, 0, 0, root);
  disc.rotation.x = Math.PI / 2;
  const balloon = M(sphere, mat(0xe8d070, { emissive: 0x403000 }), 0, 9, 0, root);
  balloon.scale.set(3, 3.6, 3);
  M(new THREE.CylinderGeometry(0.06, 0.06, 5, 3), mat(0x333333), 0, 5, 0, root);
  return root;
}

export function buildNet() {
  const g = new THREE.Group();
  const netMat = new THREE.MeshBasicMaterial({ color: 0xd8c690, wireframe: true });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), netMat);
  g.add(m);
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.18, 5, 4), mat(0x444444));
    const a = (i / 4) * Math.PI * 2;
    w.position.set(Math.cos(a), 0, Math.sin(a));
    g.add(w);
  }
  return g;
}
