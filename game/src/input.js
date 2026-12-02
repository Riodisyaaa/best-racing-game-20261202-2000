// input.js — keyboard (arrows / WASD) and mouse, in one place. The game
// reads this each frame; menus read clicks through the same state.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since the last frame was read
    this.mouseX = 0;
    this.mouseY = 0;
    this.clicked = null; // {x, y} of the last click, cleared each frame
    this.canvas = canvas;
    this.onFirstGesture = null;
    this._gestured = false;

    window.addEventListener('keydown', (e) => {
      const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
      if (gameKeys.includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this._gesture();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouseY = ((e.clientY - r.top) / r.height) * canvas.height;
    });
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      this.clicked = {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height,
      };
      this._gesture();
    });
    // Do not lose held keys when the window blurs mid-race.
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  _gesture() {
    if (!this._gestured) {
      this._gestured = true;
      this.onFirstGesture?.();
    }
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** True once for a key pressed since the last frame; call after reading. */
  wasPressed(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  /** Driving input for this frame: throttle -1..1, steer -1..1. */
  drive() {
    const up = this.down('ArrowUp', 'w');
    const down = this.down('ArrowDown', 's');
    const left = this.down('ArrowLeft', 'a');
    const right = this.down('ArrowRight', 'd');
    return {
      throttle: up ? 1 : down ? -1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
    };
  }

  /** Call at the end of each frame: edge-triggered state lives one frame. */
  endFrame() {
    this.pressed.clear();
    this.clicked = null;
  }

  /** Was the point (x, y) clicked this frame? */
  clickedIn(x, y, w, h) {
    return (
      this.clicked !== null &&
      this.clicked.x >= x &&
      this.clicked.x <= x + w &&
      this.clicked.y >= y &&
      this.clicked.y <= y + h
    );
  }

  /** Is the mouse hovering the rect (x, y, w, h)? */
  hoverIn(x, y, w, h) {
    return this.mouseX >= x && this.mouseX <= x + w && this.mouseY >= y && this.mouseY <= y + h;
  }
}
