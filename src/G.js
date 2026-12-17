// Shared game state and small math helpers
import * as THREE from 'three';

export const V3 = THREE.Vector3;

export const G = {
  time: 0,
  scene: null,
  camera: null,
  renderer: null,
  player: null,
  ships: [],        // hunter ships and allied carriers
  dragons: [],      // AI dragons (allies, enemies, wild, racers)
  turrets: [],      // player turrets and village towers
  projectiles: [],
  waves: [],
  extraTargets: [], // training targets etc.
  targets: [],      // rebuilt each frame: everything that can be hit
  fx: null,         // additive particles
  smoke: null,      // alpha particles
  terrain: null,
  map: null,
  ui: 'title',      // title | play | paused | map | dead
  shake: 0,
  aimPoint: new THREE.Vector3(),
  aimDir: new THREE.Vector3(0, 0, 1),
  aimHit: null,     // 'ground' | 'water' | 'entity' | null
  aimEntity: null,
  sites: { home: null, homePad: null, arena: null, villages: [], races: [], nests: [] },
  progress: {
    level: 1, xp: 0, gold: 300,
    unlocked: ['striker'],
    training: {},
    sunk: 0, kills: 0, races: 0, tamed: 0, explored: 0,
  },
  activity: null,   // current race / training
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function hostile(a, b) {
  return (a === 'ally' && b === 'enemy') || (a === 'enemy' && b === 'ally');
}

export function dirFromYawPitch(yaw, pitch, out = new V3()) {
  const c = Math.cos(pitch);
  return out.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
}

// Where to aim to hit a moving target with a projectile of given speed (and gravity drop)
export function leadAim(from, targetPos, targetVel, speed, gravity = 0, out = new V3()) {
  let t = from.distanceTo(targetPos) / speed;
  for (let i = 0; i < 2; i++) {
    out.copy(targetPos);
    if (targetVel) out.addScaledVector(targetVel, t);
    t = from.distanceTo(out) / speed;
  }
  out.y += 0.5 * gravity * t * t;
  return out;
}

export const MAX_LEVEL = 15;
export function xpForLevel(l) { return Math.round(80 + l * l * 15); }

export function damageMul() {
  const p = G.progress;
  const sp = G.player ? G.player.spec.id : 'striker';
  return 1 + 0.06 * (p.level - 1) + 0.06 * (p.training[sp] || 0);
}
