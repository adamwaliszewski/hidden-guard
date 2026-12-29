const MOVE = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyV'];
const curve = (v) => { const a = Math.max(0, Math.abs(v) - 0.07) / 0.93; return Math.sign(v) * Math.min(1, a ** 1.5); };

/** Keyboard + mouse as a virtual stick (cursor offset from the screen centre, no pointer lock). V or left button = scanner. */
export class Input {
  constructor(canvas, onKey) {
    this.keys = new Set(); this.fire = false; this.mx = 0; this.my = 0; this.invert = false;
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (MOVE.includes(e.code)) { this.keys.add(e.code); if (document.activeElement?.tagName !== 'BUTTON') e.preventDefault(); }
      else if (!e.repeat) onKey(e.code, e);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; this.center(); });
    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) this.fire = true; });
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { this.fire = false; });
    addEventListener('pointermove', (e) => {
      const r = this.radius;
      const x = (e.clientX - innerWidth / 2) / r, y = (e.clientY - innerHeight / 2) / r, l = Math.max(1, Math.hypot(x, y));
      this.mx = x / l; this.my = y / l;
    });
    document.documentElement.addEventListener('pointerleave', () => this.center());
  }

  center() { this.mx = this.my = 0; }
  get scan() { return this.fire || this.keys.has('KeyV'); }
  /** Pixel radius of the virtual stick. */
  get radius() { return Math.min(innerWidth, innerHeight) * 0.42; }
  /** Cursor marker position in normalised device coordinates. */
  get aim() { return { x: this.mx * this.radius * 2 / innerWidth, y: -this.my * this.radius * 2 / innerHeight }; }
  axis(neg, pos) { return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0); }

  read() {
    const cl = (v) => Math.max(-1, Math.min(1, v)), inv = this.invert ? -1 : 1;
    return {
      yaw: cl(-curve(this.mx) + this.axis('KeyD', 'KeyA') + this.axis('ArrowRight', 'ArrowLeft')),
      pitch: cl((-curve(this.my) + this.axis('ArrowDown', 'ArrowUp')) * inv),
      roll: this.axis('KeyE', 'KeyQ'),
      throttle: this.axis('KeyS', 'KeyW'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      brake: this.keys.has('Space'),
    };
  }
}
