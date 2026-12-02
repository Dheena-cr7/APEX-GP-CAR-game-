// Keyboard + mouse (pointer lock) + simple touch controls.

export class Input {
  constructor(dom) {
    this.dom = dom;
    this.down = new Set();
    this.justPressed = new Set();
    this.lookX = 0; this.lookY = 0;
    this.stick = { x: 0, y: 0 };
    this.runToggle = false;
    this.sneakToggle = false;
    this.throwAim = null;     // touch throw pad: { ax, ay (−1..1, up = forward), until }
    this.settings = { sensitivity: 1, invertY: false };
    this.locked = false;
    this.dragging = false;

    addEventListener('keydown', e => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.down.has(e.code)) this.justPressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      this.onLockChange?.(this.locked);
    });
    addEventListener('mousemove', e => {
      if (this.locked || this.dragging) { this.lookX += e.movementX; this.lookY += e.movementY; }
    });
    // Fallback when pointer lock isn't available: hold right mouse button and drag
    dom.addEventListener('mousedown', e => { if (e.button === 2) this.dragging = true; });
    addEventListener('mouseup', e => { if (e.button === 2) this.dragging = false; });
    dom.addEventListener('contextmenu', e => e.preventDefault());
  }

  lock() { try { this.dom.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sandboxed frame: fall back to right-drag / arrow keys */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  key(code) { return this.down.has(code) ? 1 : 0; }
  pressed(code) { return this.justPressed.has(code); }
  consumeLook() { const l = { x: this.lookX, y: this.lookY }; this.lookX = this.lookY = 0; return l; }
  endFrame() { this.justPressed.clear(); }

  /** On-screen joystick (left), drag-to-look (right), Jump / Run / Use buttons. */
  enableTouch(container) {
    container.classList.add('touch-on');
    const stickEl = container.querySelector('#stick'), knob = container.querySelector('#knob');
    let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
    const R = 50;
    container.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        if (t.target.closest('.tbtn, .tap')) continue;   // buttons and the minimap handle their own touches
        if (t.clientX < innerWidth * 0.45 && stickId === null) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY;
          stickEl.style.left = sx - 60 + 'px'; stickEl.style.top = sy - 60 + 'px'; stickEl.style.opacity = 1;
        } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    container.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy;
          const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
          this.stick.x = dx / R; this.stick.y = -dy / R;
        } else if (t.identifier === lookId) {
          this.lookX += (t.clientX - lx) * 1.6; this.lookY += (t.clientY - ly) * 1.6;
          lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; stickEl.style.opacity = 0.35; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    container.addEventListener('touchend', end);
    container.addEventListener('touchcancel', end);
    const btn = (id, code, toggle) => {
      const el = container.querySelector(id);
      el.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        if (toggle === 'run') { this.runToggle = !this.runToggle; this.sneakToggle = false; el.classList.toggle('on', this.runToggle); container.querySelector('#btnSneak').classList.remove('on'); }
        else if (toggle === 'sneak') { this.sneakToggle = !this.sneakToggle; this.runToggle = false; el.classList.toggle('on', this.sneakToggle); container.querySelector('#btnRun').classList.remove('on'); }
        else { this.justPressed.add(code); this.down.add(code); }
      }, { passive: false });
      el.addEventListener('touchend', e => { e.preventDefault(); this.down.delete(code); });
    };
    btn('#btnJump', 'Space');
    btn('#btnRun', null, 'run');
    btn('#btnSneak', null, 'sneak');
    btn('#btnUse', 'KeyE');
    btn('#btnItem', 'KeyF');
    btn('#btnSwap', 'KeyC');
    btn('#btnThrow', 'KeyT');
    // throw-aim pad (right side): press and drag to aim; the aim stays "armed" for a moment after you let go,
    // so one thumb can aim and then tap THROW. It never touches the movement stick or the camera drag.
    const pad = container.querySelector('#throwPad'), pk = container.querySelector('#throwKnob');
    if (pad) {
      let id = null, cx = 0, cy = 0; const PR = 52;
      const setAim = (x, y) => {
        let dx = x - cx, dy = y - cy; const d = Math.hypot(dx, dy); if (d > PR) { dx *= PR / d; dy *= PR / d; }
        pk.style.transform = `translate(${dx}px, ${dy}px)`;
        this.throwAim = { active: true, ax: dx / PR, ay: -dy / PR, until: Infinity };
      };
      pad.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        const t = e.changedTouches[0]; id = t.identifier;
        const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
        setAim(t.clientX, t.clientY);
      }, { passive: false });
      pad.addEventListener('touchmove', e => {
        e.preventDefault(); e.stopPropagation();
        for (const t of e.changedTouches) if (t.identifier === id) setAim(t.clientX, t.clientY);
      }, { passive: false });
      const end = e => {
        e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === id) {
          id = null; pk.style.transform = '';
          if (this.throwAim) this.throwAim.until = performance.now() + 2500;
        }
      };
      pad.addEventListener('touchend', end); pad.addEventListener('touchcancel', end);
    }
  }
}
