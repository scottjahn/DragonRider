// HTML overlay HUD
import { G, xpForLevel, MAX_LEVEL } from './G.js';
import { SPECIES } from './species.js';
import { touchText } from './touch.js';

const $ = (id) => document.getElementById(id);
let els = null;
let hitT = 0, dmgT = 0, promptText = '', promptSetAt = 0;

export function initHUD() {
  els = {
    hud: $('hud'), name: $('dragonName'), lvl: $('lvl'), xp: $('xpBar'), xpText: $('xpText'),
    hp: $('hpBar'), st: $('stBar'), br: $('brBar'), brLabel: $('brLabel'), sp: $('spBar'), spLabel: $('spLabel'),
    gold: $('gold'), allies: $('allies'), sunk: $('sunk'), kills: $('kills'),
    prompt: $('prompt'), messages: $('messages'), center: $('centerMsg'), hit: $('hitmarker'),
    vignette: $('damageVignette'), race: $('raceHud'), net: $('netWarn'), cross: $('crosshair'),
    stable: $('stable'), stableList: $('stableList'), mode: $('modeLine'), coords: $('coords'),
  };
}

export function message(text, color = '#fff') {
  if (!els) return;
  const d = document.createElement('div');
  d.className = 'msg';
  d.style.color = color;
  d.textContent = touchText(text);
  els.messages.prepend(d);
  while (els.messages.children.length > 7) els.messages.lastChild.remove();
  setTimeout(() => d.classList.add('fade'), 4500);
  setTimeout(() => d.remove(), 6000);
}

let centerTimer = null;
export function centerMessage(text, sub = '', ms = 2600) {
  if (!els) return;
  els.center.innerHTML = `<div class="big">${text}</div>${sub ? `<div class="sub">${touchText(sub)}</div>` : ''}`;
  els.center.classList.add('show');
  clearTimeout(centerTimer);
  centerTimer = setTimeout(() => els.center.classList.remove('show'), ms);
}

export function prompt(text) {
  promptText = touchText(text);
  promptSetAt = G.time;
}

export function hitmarker() { hitT = 0.15; }
export function damageFlash() { dmgT = 0.5; }

export function setRaceHud(html) {
  if (!els) return;
  els.race.innerHTML = touchText(html) || '';
  els.race.style.display = html ? 'block' : 'none';
}

export function updateHUD(dt) {
  const p = G.player, pr = G.progress;
  if (!p) return;
  els.name.textContent = p.spec.name;
  els.lvl.textContent = pr.level >= MAX_LEVEL ? `${pr.level} (MAX)` : pr.level;
  const need = xpForLevel(pr.level);
  els.xp.style.width = (pr.level >= MAX_LEVEL ? 100 : (pr.xp / need) * 100) + '%';
  els.xpText.textContent = pr.level >= MAX_LEVEL ? 'Mother of All Dragons tamed' : `${Math.floor(pr.xp)} / ${need} XP`;
  els.hp.style.width = Math.max(0, (p.hp / p.maxHp) * 100) + '%';
  els.st.style.width = p.stamina + '%';
  els.br.style.width = p.breath.display() * 100 + '%';
  els.brLabel.textContent = p.breath.label();
  const spReady = p.specialCd <= 0;
  els.sp.style.width = (spReady ? 100 : (1 - p.specialCd / p.spec.specialCd) * 100) + '%';
  els.spLabel.textContent = touchText(`[R] ${p.spec.special}${spReady ? ' — READY' : ''}`);
  els.sp.parentElement.classList.toggle('ready', spReady);
  els.gold.textContent = Math.floor(pr.gold);
  els.allies.textContent = G.dragons.filter((d) => d.alive && d.faction === 'ally' && d.role === 'wing').length;
  els.sunk.textContent = pr.sunk;
  els.kills.textContent = pr.kills;
  els.coords.textContent = `${Math.round(p.pos.x)}, ${Math.round(p.pos.z)}  alt ${Math.round(p.pos.y)}m  ${Math.round(p.speed)} km/h`;

  let mode = '';
  if (p.state === 'docked') mode = 'DOCKED — [F] launch · [1-6] switch dragon';
  else if (p.state === 'landed') mode = 'LANDED — [Space] take off · WASD walk';
  else if (G.turretMode) mode = 'TURRET PLACEMENT — [Left click] build (100 gold) · [T] cancel';
  els.mode.textContent = touchText(mode);
  els.mode.style.display = mode ? 'block' : 'none';

  if (G.time - promptSetAt > 0.15) promptText = '';
  els.prompt.textContent = promptText;
  els.prompt.style.display = promptText ? 'block' : 'none';

  hitT -= dt;
  els.hit.style.opacity = hitT > 0 ? 1 : 0;
  dmgT -= dt;
  els.vignette.style.opacity = Math.max(0, dmgT) * 1.4 + (p.hp / p.maxHp < 0.3 ? 0.25 + Math.sin(G.time * 6) * 0.1 : 0);
  els.net.style.display = p.netted > 0 ? 'block' : 'none';
  if (p.netted > 0) els.net.textContent = touchText(`NETTED! Mash SPACE to break free (${p.netStrength})`);
  els.cross.classList.toggle('enemy', !!G.aimEntity);
  els.cross.style.display = p.state === 'docked' ? 'none' : 'block';
  els.stable.style.display = p.state === 'docked' ? 'block' : 'none';
}

export function renderStable() {
  const pr = G.progress, p = G.player;
  els.stableList.innerHTML = SPECIES.map((s, i) => {
    const unlocked = pr.unlocked.includes(s.id);
    const cur = p.spec.id === s.id;
    const tr = pr.training[s.id] || 0;
    return `<div class="card ${unlocked ? '' : 'locked'} ${cur ? 'current' : ''}">
      <div class="key">${i + 1}</div>
      <div class="swatch" style="background:#${s.color.toString(16).padStart(6, '0')};border-color:#${s.accent.toString(16).padStart(6, '0')}"></div>
      <div class="info"><b>${s.name}</b> ${cur ? '<span class="tag">RIDING</span>' : ''}<br>
      ${unlocked ? `<small>${s.breathName} · ${s.special} · HP ${s.hp} · Training ${tr}/5</small><br><small class="desc">${s.desc}</small>` : `<small>Unlocks at level ${s.level}</small>`}</div></div>`;
  }).join('');
}
