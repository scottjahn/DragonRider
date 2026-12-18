// Touch controls for phones and tablets.
// Everything here feeds the same Input object the keyboard and mouse use: buttons hold or tap
// key codes, and drags add to the mouse deltas, so the game logic needs no touch-specific paths.
import { G } from './G.js';

export function isTouchDevice() {
  // ?touch forces the touch layout (handy for checking it on a desktop); ?touch=0 turns it off
  const q = new URLSearchParams(location.search).get('touch');
  if (q !== null) return q !== '0';
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
}

// [id, label, key code, kind] — kind 'hold' keeps the key down while touched; 'fire' drives the mouse button.
const BUTTONS = [
  ['tFire', 'FIRE', null, 'fire'],
  ['tUp', 'UP', 'Space', 'hold'],
  ['tDown', 'DIVE', 'KeyC', 'hold'],
  ['tBoost', 'BOOST', 'ShiftLeft', 'hold'],
  ['tDodge', 'ROLL', null, 'dodge'],
  ['tSpecial', 'SPECIAL', 'KeyR', 'hold'],
  ['tAction', 'ACTION', 'KeyE', 'hold'],
  ['tMap', 'MAP', 'KeyM', 'hold'],
  ['tTurret', 'TURRET', 'KeyT', 'hold'],
  ['tDock', 'DOCK', 'KeyF', 'hold'],
  ['tQuit', 'QUIT', 'Backspace', 'hold'],
  ['tPause', '❚❚', null, 'pause'],
];

const STICK_R = 60;          // px the knob can travel
const STICK_YAW = 900;       // mouse-pixel equivalents per second at full deflection
const STICK_PITCH = 600;
const LOOK_GAIN = 1.5;       // touch drags move further per pixel than a mouse

export class TouchControls {
  constructor(input, { onPause }) {
    this.input = input;
    this.onPause = onPause;
    this.stick = null;       // { id, ox, oy, x, y }
    this.looks = new Map();  // touch id -> last {x, y}
    this.el = document.getElementById('touch');
    this.build();
  }

  build() {
    const el = this.el;
    el.innerHTML = `<div id="tLook"></div><div id="tStickZone"></div>
      <div id="tStick" class="hidden"><div id="tKnob"></div></div>` +
      BUTTONS.map(([id, label]) => `<div id="${id}" class="tbtn">${label}</div>`).join('');
    this.btn = {};
    for (const [id, , code, kind] of BUTTONS) {
      const b = document.getElementById(id);
      this.btn[id] = b;
      this.bindButton(b, code, kind);
    }
    this.stickEl = document.getElementById('tStick');
    this.knobEl = document.getElementById('tKnob');

    const zone = document.getElementById('tStickZone');
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      if (this.stick) return;
      this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 };
      this.stickEl.style.left = t.clientX + 'px';
      this.stickEl.style.top = t.clientY + 'px';
      this.stickEl.classList.remove('hidden');
      this.knobEl.style.transform = 'translate(-50%,-50%)';
    }, { passive: false });

    const look = document.getElementById('tLook');
    look.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) this.looks.set(t.identifier, { x: t.clientX, y: t.clientY });
    }, { passive: false });

    // moves and ends are tracked on the window so a finger can slide off the element it started on
    addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) {
          let dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
          const d = Math.hypot(dx, dy);
          if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
          this.stick.x = dx / STICK_R;
          this.stick.y = dy / STICK_R;
          this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        }
        const last = this.looks.get(t.identifier);
        if (last) {
          this.input.mdx += (t.clientX - last.x) * LOOK_GAIN;
          this.input.mdy += (t.clientY - last.y) * LOOK_GAIN;
          last.x = t.clientX; last.y = t.clientY;
        }
      }
      if (G.ui === 'play' && !e.target.closest?.('#stable')) e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) {
          this.stick = null;
          this.stickEl.classList.add('hidden');
          this.setWalkKeys(0, 0);
        }
        this.looks.delete(t.identifier);
      }
    };
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);

    // tap a stable card to switch dragons (a drag scrolls the list instead)
    const list = document.getElementById('stableList');
    let tapStart = null;
    list.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      tapStart = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    list.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0], card = e.target.closest('.card');
      if (!card || !tapStart || Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) > 12) return;
      e.preventDefault();
      this.tap('Digit' + ([...card.parentElement.children].indexOf(card) + 1));
    }, { passive: false });
    // tap the big map to close it
    document.getElementById('bigmap').addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (G.ui === 'map') this.tap('KeyM');
    }, { passive: false });
  }

  bindButton(b, code, kind) {
    const input = this.input;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0];
      b.classList.add('on');
      if (kind === 'fire') {
        input.lmb = true; input.clicked = true;
        this.looks.set(t.identifier, { x: t.clientX, y: t.clientY }); // drag the fire button to aim
      } else if (kind === 'dodge') {
        this.tap(this.stick && this.stick.x < -0.2 ? 'KeyA' : 'KeyD');
      } else if (kind === 'pause') {
        this.onPause();
      } else {
        input.press(code);
      }
    }, { passive: false });
    const up = (e) => {
      e.preventDefault();
      b.classList.remove('on');
      if (kind === 'fire') input.lmb = false;
      else if (code) input.release(code);
    };
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
  }

  tap(code) {
    this.input.press(code);
    setTimeout(() => this.input.release(code), 60);
  }

  setWalkKeys(x, y) {
    // only release keys the stick itself pressed, so a keyboard on a hybrid device still works
    this.held ??= new Set();
    const set = (code, on) => {
      if (on && !this.held.has(code)) { this.held.add(code); this.input.press(code); }
      else if (!on && this.held.has(code)) { this.held.delete(code); this.input.release(code); }
    };
    set('KeyW', y < -0.35);
    set('KeyS', y > 0.35);
    set('KeyA', x < -0.35);
    set('KeyD', x > 0.35);
  }

  // Called once per frame before the player updates.
  update(dt) {
    const p = G.player;
    if (!p) return;
    const s = this.stick;
    if (p.state === 'landed') {
      // walking: the stick acts as WASD
      this.setWalkKeys(s ? s.x : 0, s ? s.y : 0);
    } else if (s && p.state !== 'docked') {
      // flying: the stick steers (push up to climb, like a flight stick when inverted is off)
      this.setWalkKeys(0, 0);
      this.input.mdx += s.x * STICK_YAW * dt;
      this.input.mdy += s.y * STICK_PITCH * dt;
    }

    // show only the buttons that do something right now
    const docked = p.state === 'docked', landed = p.state === 'landed';
    document.body.classList.toggle('docked', docked);
    const show = (id, on) => this.btn[id].classList.toggle('hidden', !on);
    show('tFire', !docked);
    show('tUp', !docked);
    show('tDown', !docked && !landed);
    show('tBoost', !docked);
    show('tDodge', !docked && !landed);
    show('tSpecial', !docked);
    show('tTurret', !docked);
    show('tQuit', !!G.activity);
    const promptEl = document.getElementById('prompt');
    const prompting = promptEl.style.display === 'block';
    const action = prompting && promptEl.textContent.startsWith('[Action]');
    show('tAction', action || this.input.down('KeyE'));
    this.btn.tDock.textContent = docked ? 'LAUNCH' : 'DOCK';
    this.btn.tDock.classList.toggle('glow', docked || (prompting && promptEl.textContent.startsWith('[Dock]')));
    this.btn.tUp.textContent = landed ? 'TAKE OFF' : 'UP';
    this.btn.tFire.textContent = G.turretMode ? 'BUILD' : 'FIRE';
    this.btn.tSpecial.classList.toggle('glow', p.specialCd <= 0);
    this.btn.tUp.classList.toggle('glow', p.netted > 0 || landed);
  }
}

// Swap keyboard hints in HUD text for the names of the on-screen buttons.
const LABELS = [
  [/\[F\] launch/g, '[Launch]'], [/\[Left click\]/g, '[Fire]'], [/\[E\]/g, '[Action]'], [/\[F\]/g, '[Dock]'], [/\[Space\]/g, '[Up]'],
  [/\[R\]/g, '[Special]'], [/\[T\]/g, '[Turret]'], [/\[M\]/g, '[Map]'], [/\[Backspace\]/g, '[Quit]'],
  [/\[1-6\] switch dragon/g, 'tap a dragon to switch'], [/WASD walk/g, 'stick to walk'], [/Mash SPACE/g, 'Mash UP'],
];
export function touchText(text) {
  if (!G.touch || !text) return text;
  for (const [re, s] of LABELS) text = text.replace(re, s);
  return text;
}
