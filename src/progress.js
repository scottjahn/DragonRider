// XP, levels, gold, unlocks, saving
import { G, xpForLevel, MAX_LEVEL } from './G.js';
import { SPECIES } from './species.js';
import { message, centerMessage } from './hud.js';
import { sound } from './audio.js';

const SAVE_KEY = 'dragonrider-save-v1';

export function addXP(n, reason) {
  const p = G.progress;
  if (p.level >= MAX_LEVEL) return;
  p.xp += n;
  if (reason) message(`+${n} XP  ${reason}`, '#c8a8ff');
  while (p.level < MAX_LEVEL && p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level++;
    onLevelUp();
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
}

export function addGold(n) {
  G.progress.gold += n;
  if (n > 0) sound('coin', 0.6);
}

function onLevelUp() {
  const p = G.progress;
  sound('levelup');
  let sub = 'Your dragons grow stronger';
  for (const s of SPECIES) {
    if (s.level <= p.level && !p.unlocked.includes(s.id)) {
      p.unlocked.push(s.id);
      sub = `New dragon tamed: ${s.name}! Dock at a carrier or Havenhold [F] to ride it`;
      message(`NEW DRAGON: ${s.name} (${s.breathName})`, '#ffd34d');
      if (s.id === 'mother') {
        centerMessage('THE MOTHER OF ALL DRAGONS', 'She has answered your call. Dock [F] and ride her into legend.', 6000);
        save();
        return;
      }
    }
  }
  centerMessage(`LEVEL ${p.level}`, sub, 3500);
  if (G.player) G.player.recalc(true);
  save();
}

export function save() {
  try {
    const data = {
      progress: G.progress,
      species: G.player ? G.player.spec.id : 'striker',
      turrets: G.turrets.filter((t) => !t.permanent && t.alive).map((t) => [Math.round(t.pos.x), Math.round(t.pos.z)]),
      mask: G.map ? G.map.maskData() : null,
      races: G.sites.races.map((r) => r.best),
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (e) { /* storage full or unavailable */ }
}

export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}

export function wipeSave() { localStorage.removeItem(SAVE_KEY); }
