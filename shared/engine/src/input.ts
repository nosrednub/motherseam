// Keyboard and mouse state, sampled once per fixed update.

import type { Screen } from './screen';

const BLOCKED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

export class Input {
  private down = new Map<string, number>(); // code -> press order
  private pressed = new Set<string>();
  private released = new Set<string>();
  private order = 0;
  /** Characters typed since the last update (for text fields). */
  typed: string[] = [];
  /** While true (e.g. a page dialog is open) the game hears nothing and leaves the keys alone. */
  suspended = false;

  /** px/py: where the latest press happened (so fast clicks hit-test where they landed). */
  mouse = { x: 0, y: 0, px: 0, py: 0, down: false, right: false, pressed: false, rightPressed: false, released: false, wheel: 0 };
  /** Presses are queued and handed out one per update, so quick clicks are never merged. */
  private pressQ: { x: number; y: number; right: boolean }[] = [];
  private mouseReleasedQ = false;
  private wheelQ = 0;

  constructor(target: Window, screen: Screen) {
    // typing into a text box on the page isn't for the game
    const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    target.addEventListener('keydown', (e) => {
      if (this.suspended || typing(e)) return;
      if (BLOCKED.has(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) {
        this.down.set(e.code, ++this.order);
        this.pressed.add(e.code);
      }
      if (e.key.length === 1) this.typed.push(e.key);
      else if (e.key === 'Backspace') this.typed.push('\b');
    });
    target.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.released.add(e.code);
    });
    target.addEventListener('blur', () => this.down.clear());

    const canvas = screen.canvas;
    const move = (e: MouseEvent) => {
      const p = screen.toNative(e.clientX, e.clientY);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    };
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mousedown', (e) => {
      if (this.suspended) return;
      move(e);
      const right = e.button === 2;
      this.pressQ.push({ x: this.mouse.x, y: this.mouse.y, right });
      if (right) this.mouse.right = true;
      else this.mouse.down = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.mouse.right = false;
      else {
        this.mouse.down = false;
        this.mouseReleasedQ = true;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheelQ += Math.sign(e.deltaY);
      },
      { passive: false },
    );
  }

  /** Call at the start of each update to latch queued mouse events. */
  beginFrame() {
    const p = this.pressQ.shift();
    this.mouse.pressed = !!p && !p.right;
    this.mouse.rightPressed = !!p && p.right;
    if (p) {
      this.mouse.px = this.mouse.x = p.x;
      this.mouse.py = this.mouse.y = p.y;
    }
    this.mouse.released = this.mouseReleasedQ && !this.pressQ.length;
    if (this.mouse.released) this.mouseReleasedQ = false;
    this.mouse.wheel = this.wheelQ;
    this.wheelQ = 0;
  }

  /** Call at the end of each update. */
  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.typed.length = 0;
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  wasPressed(...codes: string[]): boolean {
    return codes.some((c) => this.pressed.has(c));
  }

  wasReleased(...codes: string[]): boolean {
    return codes.some((c) => this.released.has(c));
  }

  /** When the key went down; higher means more recent. 0 if not held. */
  pressOrder(...codes: string[]): number {
    let best = 0;
    for (const c of codes) best = Math.max(best, this.down.get(c) ?? 0);
    return best;
  }

  /** Every key code pressed since the last update (for key-binding screens). */
  pressedCodes(): string[] {
    return [...this.pressed];
  }

  /** Swallow a press so later checks this frame don't see it. */
  consume(...codes: string[]) {
    for (const c of codes) this.pressed.delete(c);
  }
}
