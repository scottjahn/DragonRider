// Tiny procedural sound engine (WebAudio, no asset files)
import { G, clamp } from './G.js';

let ctx = null, master = null, noiseBuf = null, windGain = null, windFilter = null;
let lastPlayed = {};

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = 0.45;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // wind loop
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  src.connect(windFilter).connect(windGain).connect(master);
  src.start();
}

export function setWind(level) {
  if (!ctx) return;
  windGain.gain.setTargetAtTime(clamp(level, 0, 1) * 0.22, ctx.currentTime, 0.2);
  windFilter.frequency.setTargetAtTime(300 + level * 900, ctx.currentTime, 0.2);
}

function env(g, t, a, peak, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
}
function noise(t, dur, type, freq, q, peak, freqEnd) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = ctx.createGain();
  env(g, t, 0.005, peak, dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random()); s.stop(t + dur + 0.1);
}
function tone(t, dur, type, f0, f1, peak, attack = 0.005) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  env(g, t, attack, peak, dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.1);
}

export function sound(type, vol = 1) {
  if (!ctx || vol < 0.02) return;
  const now = ctx.currentTime;
  if (lastPlayed[type] && now - lastPlayed[type] < 0.04) return;
  lastPlayed[type] = now;
  const v = vol;
  switch (type) {
    case 'plasma':
      tone(now, 0.45, 'sawtooth', 1500, 140, 0.25 * v);
      tone(now, 0.3, 'square', 900, 300, 0.08 * v);
      noise(now, 0.25, 'highpass', 2500, 0.7, 0.2 * v);
      break;
    case 'explosion':
      noise(now, 1.3, 'lowpass', 900, 0.8, 0.9 * v, 80);
      tone(now, 0.6, 'sine', 110, 35, 0.6 * v);
      break;
    case 'bigexplosion':
      noise(now, 2.2, 'lowpass', 700, 0.8, 1.0 * v, 50);
      tone(now, 1.2, 'sine', 80, 25, 0.8 * v);
      break;
    case 'fire': noise(now, 0.22, 'bandpass', 700, 0.6, 0.35 * v); break;
    case 'acid':
      tone(now, 0.25, 'square', 420, 90, 0.12 * v);
      noise(now, 0.2, 'bandpass', 1500, 2, 0.2 * v);
      break;
    case 'shock':
      tone(now, 0.8, 'sine', 90, 28, 0.9 * v);
      noise(now, 0.6, 'lowpass', 400, 1, 0.5 * v, 60);
      break;
    case 'zap':
      noise(now, 0.2, 'highpass', 3000, 0.5, 0.4 * v);
      tone(now, 0.15, 'square', 1800, 600, 0.12 * v);
      break;
    case 'frost':
      noise(now, 0.7, 'highpass', 5000, 0.4, 0.35 * v, 1500);
      tone(now, 0.5, 'triangle', 1200, 2400, 0.1 * v);
      break;
    case 'net':
      tone(now, 0.25, 'triangle', 220, 70, 0.35 * v);
      noise(now, 0.18, 'lowpass', 1000, 1, 0.3 * v);
      break;
    case 'cannon':
      noise(now, 0.5, 'lowpass', 1200, 1, 0.6 * v, 150);
      tone(now, 0.3, 'sine', 140, 50, 0.4 * v);
      break;
    case 'bolt': noise(now, 0.12, 'bandpass', 1800, 3, 0.3 * v); break;
    case 'splash': noise(now, 0.7, 'lowpass', 1600, 0.5, 0.45 * v, 200); break;
    case 'hit': tone(now, 0.08, 'sine', 1100, 900, 0.15 * v); break;
    case 'hurt': tone(now, 0.25, 'sawtooth', 200, 90, 0.25 * v); noise(now, 0.15, 'lowpass', 800, 1, 0.3 * v); break;
    case 'ring':
      tone(now, 0.5, 'sine', 880, 0, 0.25 * v);
      tone(now + 0.08, 0.6, 'sine', 1320, 0, 0.2 * v);
      break;
    case 'levelup':
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(now + i * 0.09, 0.5, 'triangle', f, 0, 0.22 * v));
      break;
    case 'coin': tone(now, 0.12, 'square', 1200, 0, 0.08 * v); tone(now + 0.07, 0.2, 'square', 1600, 0, 0.08 * v); break;
    case 'roar':
      tone(now, 1.0, 'sawtooth', 160, 55, 0.35 * v, 0.08);
      noise(now, 0.9, 'bandpass', 500, 1.5, 0.35 * v, 150);
      break;
    case 'click': tone(now, 0.05, 'square', 700, 0, 0.08 * v); break;
    case 'error': tone(now, 0.2, 'square', 180, 120, 0.12 * v); break;
    case 'whoosh': noise(now, 0.4, 'bandpass', 600, 1, 0.3 * v, 1800); break;
  }
}

export function soundAt(type, pos, vol = 1, range = 900) {
  if (!G.camera) return;
  const d = pos.distanceTo(G.camera.position);
  const v = vol * clamp(1 - d / range, 0, 1);
  if (v > 0.03) sound(type, v);
}
