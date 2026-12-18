// Keyboard + pointer-lock mouse input
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.lmb = false; this.clicked = false;
    this.locked = false;
    addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'Backspace', 'ControlLeft', 'KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.justPressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.lmb = false; });
    addEventListener('mousemove', (e) => {
      if (!this.locked && !this.fallback) return;
      this.mdx += e.movementX; this.mdy += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked && !this.fallback) return;
      if (e.button === 0) { this.lmb = true; this.clicked = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.lmb = false; });
    addEventListener('wheel', (e) => { this.wheel += e.deltaY; }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) { this.lmb = false; this.keys.clear(); }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }
  // used by the touch controls to hold and release virtual keys
  press(code) {
    if (!this.keys.has(code)) this.justPressed.add(code);
    this.keys.add(code);
  }
  release(code) { this.keys.delete(code); }
  lock() {
    // Touch devices have no pointer to lock: go straight to play.
    if (this.touch) { if (this.onLockChange) this.onLockChange(true); return; }
    // Some embedded browsers refuse pointer lock: fall back to plain mouse movement.
    const fail = () => {
      if (document.pointerLockElement === this.canvas) return;
      this.fallback = true;
      if (this.onLockChange) this.onLockChange(true);
    };
    try {
      const r = this.canvas.requestPointerLock?.({ unadjustedMovement: true });
      if (r && r.catch) r.catch(() => { try { const r2 = this.canvas.requestPointerLock(); if (r2 && r2.catch) r2.catch(fail); } catch (e) { fail(); } });
      else if (!this.canvas.requestPointerLock) fail();
    } catch (e) { fail(); }
    setTimeout(() => { if (!this.locked && !this.fallback) fail(); }, 600);
  }
  down(code) { return this.keys.has(code); }
  pressed(code) { return this.justPressed.has(code); }
  endFrame() {
    this.justPressed.clear();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.clicked = false;
  }
}
