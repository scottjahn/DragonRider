// Dragon Rider: Skies of the Hunter War — entry point and main loop
import * as THREE from 'three';
import { G, V3, hostile } from './G.js';
import { Terrain, Ocean, Clouds, buildSky, buildSettlements, heightAt } from './world.js';
import { Particles } from './particles.js';
import { initLights, updateProjectiles } from './weapons.js';
import { Player } from './player.js';
import { initFleets, updateFleets } from './ships.js';
import { initDragons, updateDragons } from './ai.js';
import { Turret, toggleTurretMode, updateTurretPlacement, updateTurrets } from './turrets.js';
import { updateActivities } from './activities.js';
import { WorldMap } from './map.js';
import { Input } from './input.js';
import { initHUD, updateHUD, message, centerMessage } from './hud.js';
import { initAudio, sound } from './audio.js';
import { save, load, wipeSave } from './progress.js';
import { initPWA, promptInstall } from './pwa.js';
import { TouchControls, isTouchDevice } from './touch.js';

initPWA();

const FOG = 0xa9c4d8;
const $ = (id) => document.getElementById(id);
const setStatus = (t) => { $('loading').textContent = t; };

// ---------- renderer / scene ----------
G.touch = isTouchDevice();
if (G.touch) document.body.classList.add('touch');
const renderer = new THREE.WebGLRenderer({ antialias: !G.touch, powerPreference: 'high-performance' });
// phones have very dense screens and weaker GPUs: render at a lower resolution there
renderer.setPixelRatio(Math.min(devicePixelRatio, G.touch ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(FOG, 700, 3300);
scene.background = new THREE.Color(FOG);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.5, 12000);
G.scene = scene; G.camera = camera; G.renderer = renderer;
G.settings = { sens: 1, invert: false };

const hemi = new THREE.HemisphereLight(0xd6ecff, 0x56604a, 1.3);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
const sunDir = new V3(0.4, 0.6, 0.3).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(G.touch ? 1024 : 2048, G.touch ? 1024 : 2048);
const sc = sun.shadow.camera;
sc.left = -160; sc.right = 160; sc.top = 160; sc.bottom = -160; sc.near = 10; sc.far = 1200;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);

const sky = buildSky(scene, FOG);
const ocean = new Ocean(scene);
const clouds = new Clouds(scene);
G.terrain = new Terrain(scene);
G.fx = new Particles(scene, 7000, true);
G.smoke = new Particles(scene, 4000, false);
G.fx.setViewport(innerHeight, camera.fov);
G.smoke.setViewport(innerHeight, camera.fov);
initLights(scene);

const input = new Input(renderer.domElement);
input.touch = G.touch;
const touch = G.touch ? new TouchControls(input, { onPause: () => input.onLockChange(false) }) : null;
initHUD();

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  G.fx.setViewport(innerHeight, camera.fov);
  G.smoke.setViewport(innerHeight, camera.fov);
});

// ---------- world setup ----------
let ready = false;
async function setup() {
  const frame = () => new Promise((r) => setTimeout(r, 16));
  setStatus('Raising the archipelago...');
  await frame();
  buildSettlements(scene);
  setStatus('Charting the seas...');
  await frame();
  G.map = new WorldMap();

  const saveData = load();
  if (saveData) {
    Object.assign(G.progress, saveData.progress);
    if (saveData.mask) G.map.loadMask(saveData.mask);
    if (saveData.races) saveData.races.forEach((b, i) => { if (G.sites.races[i]) G.sites.races[i].best = b; });
  }
  setStatus('Saddling your dragon...');
  await frame();
  G.player = new Player();
  if (saveData && saveData.species && G.progress.unlocked.includes(saveData.species)) G.player.setSpecies(saveData.species);
  G.player.recalc(true);

  // village towers
  for (const t of G.sites.towers) G.turrets.push(new Turret(t.x, t.z, { tower: true }));
  for (const v of G.sites.villages) for (const t of v.towers) G.turrets.push(new Turret(t.x, t.z, { tower: true }));
  if (saveData && saveData.turrets) for (const [x, z] of saveData.turrets) G.turrets.push(new Turret(x, z));

  setStatus('Hunter fleets are setting sail...');
  await frame();
  initFleets();
  initDragons();

  setStatus('Building terrain...');
  await frame();
  let remaining = 1;
  let guard = 0;
  while (remaining > 0 && guard++ < 60) {
    remaining = G.terrain.update(G.player.pos.x, G.player.pos.z, 12);
    setStatus(`Building terrain... ${remaining} chunks left`);
    await frame();
  }
  ready = true;
  setStatus('');
  $('playBtn').disabled = false;
  $('playBtn').textContent = saveData ? 'Continue Adventure' : 'Begin Adventure';
  if (saveData) $('resetBtn').style.display = 'inline-block';
}

// ---------- UI flow ----------
function startPlaying() {
  if (!ready) return;
  initAudio();
  if (G.touch) {
    // fill the screen and hold landscape where the browser allows it (not supported on iOS Safari)
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
  }
  input.lock();
}
$('playBtn').addEventListener('click', () => {
  startPlaying();
  if (G.ui === 'title') {
    setTimeout(() => {
      centerMessage('HAVENHOLD', 'The hunters are coming. Sink their ships, train your dragons, and rise.', 5000);
      message('Tip: [M] opens your map — it fills in as you explore.', '#ddd');
      message('Tip: Fly through the yellow beacons to race, visit the Arena to train.', '#ddd');
    }, 600);
  }
});
$('resumeBtn').addEventListener('click', startPlaying);
$('resetBtn').addEventListener('click', () => {
  if (confirm('Erase your saved progress and start over?')) { wipeSave(); location.reload(); }
});
$('installBtn').addEventListener('click', () => promptInstall());
$('sens').addEventListener('input', (e) => { G.settings.sens = parseFloat(e.target.value); });
$('invert').addEventListener('change', (e) => { G.settings.invert = e.target.checked; });
renderer.domElement.addEventListener('click', () => { if (G.ui === 'play' && !input.locked) startPlaying(); });

// pause when the tab or app goes to the background (phones switch apps a lot)
document.addEventListener('visibilitychange', () => { if (document.hidden && (G.ui === 'play' || G.ui === 'map')) input.onLockChange(false); });

input.onLockChange = (locked) => {
  if (locked) {
    G.ui = 'play';
    $('title').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('bigmap').classList.add('hidden');
  } else if (G.ui === 'play' || G.ui === 'map') {
    G.ui = 'paused';
    $('pause').classList.remove('hidden');
    $('bigmap').classList.add('hidden');
    save();
  }
};

// ---------- aiming ----------
const tmp = new V3(), tmp2 = new V3();
function computeAim() {
  const origin = camera.position;
  const dir = camera.getWorldDirection(G.aimDir);
  let bestT = 1600, ent = null, hit = null;
  for (const e of G.targets) {
    if (!e.alive || !hostile('ally', e.faction)) continue;
    tmp.subVectors(e.pos, origin);
    const t = tmp.dot(dir);
    if (t < 0 || t - e.bound > bestT) continue;
    const perp2 = tmp.lengthSq() - t * t;
    if (perp2 > e.bound * e.bound) continue;
    for (let s = Math.max(0, t - e.bound); s <= t + e.bound; s += 1.5) {
      tmp2.copy(origin).addScaledVector(dir, s);
      if (e.hitTest(tmp2, 1.5)) { if (s < bestT) { bestT = s; ent = e; } break; }
    }
  }
  for (let s = 6; s < bestT; s += s < 300 ? 4 : 12) {
    tmp2.copy(origin).addScaledVector(dir, s);
    const gh = heightAt(tmp2.x, tmp2.z);
    if (tmp2.y < gh) { bestT = s; ent = null; hit = 'ground'; break; }
    if (tmp2.y < 0) { bestT = s; ent = null; hit = 'water'; break; }
  }
  G.aimPoint.copy(origin).addScaledVector(dir, bestT);
  G.aimEntity = ent;
  G.aimHit = ent ? 'entity' : hit;
}

function rebuildTargets() {
  const t = G.targets;
  t.length = 0;
  if (G.player.alive) t.push(G.player);
  for (const d of G.dragons) if (d.alive) t.push(d);
  for (const s of G.ships) if (s.alive) t.push(s);
  for (const tu of G.turrets) if (tu.alive) t.push(tu);
  for (const x of G.extraTargets) if (x.alive) t.push(x);
}

// ---------- main loop ----------
const clock = new THREE.Clock();
let forcedDt = null;
let saveTimer = 15, minimapTimer = 0;
const minimap = $('minimap');
const bigmapCanvas = $('bigmapCanvas');

function tick() {
  requestAnimationFrame(tick);
  const dt = forcedDt ?? Math.min(clock.getDelta(), 0.05);
  if (!ready) { renderer.render(scene, camera); return; }
  const p = G.player;

  if (G.ui === 'play') {
    // global keys
    if (input.fallback && input.pressed('Escape')) { input.onLockChange(false); return; }
    if (input.pressed('KeyM')) {
      G.ui = 'map';
      $('bigmap').classList.remove('hidden');
      G.map.drawBig(bigmapCanvas);
      sound('click');
    }
    if (input.pressed('KeyT') && p.state !== 'docked') toggleTurretMode();

    G.time += dt;
    rebuildTargets();
    if (touch) touch.update(dt);
    const wasDocked = p.state === 'docked';
    p.update(dt, input);
    if (input.pressed('KeyF') && !wasDocked && p.state !== 'docked' && p.alive && !G.activity) p.tryDock();
    updateTurretPlacement(input);
    updateFleets(dt);
    updateDragons(dt);
    updateTurrets(dt);
    updateProjectiles(dt);
    updateActivities(dt, input);
    G.map.update(dt);

    saveTimer -= dt;
    if (saveTimer <= 0) { saveTimer = 15; save(); }
  } else if (G.ui === 'map') {
    if (input.pressed('KeyM') || input.pressed('Escape')) {
      G.ui = 'play';
      $('bigmap').classList.add('hidden');
    }
  }

  // world streaming + visuals continue even while paused (cheap)
  G.terrain.update(p.pos.x, p.pos.z, 2);
  p.updateCamera(dt, camera);
  computeAim();
  ocean.update(dt, camera.position.x, camera.position.z);
  clouds.update(dt, p.pos.x, p.pos.z);
  sky.position.copy(camera.position);
  sun.position.copy(p.pos).addScaledVector(sunDir, 500);
  sun.target.position.copy(p.pos);
  if (G.ui === 'play') {
    G.fx.update(dt);
    G.smoke.update(dt);
  }
  updateHUD(dt);
  minimapTimer -= dt;
  if (minimapTimer <= 0) { minimapTimer = 0.1; G.map.drawMinimap(minimap); }
  input.endFrame();
  renderer.render(scene, camera);
}

setup().catch((e) => { console.error(e); setStatus('Failed to build the world: ' + e.message); });
tick();

// dev hooks for debugging in the console
if (import.meta.env.DEV) {
  window.G = G;
  window.__input = input;
  window.__step = (n = 1, dt = 1 / 30) => { forcedDt = dt; try { for (let i = 0; i < n; i++) tick(); } finally { forcedDt = null; } };
}
