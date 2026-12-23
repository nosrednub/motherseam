// Immediate-mode canvas UI: buttons are declared during update and drawn afterwards.
// Every button works from the keyboard too: arrows move focus to the nearest button that way,
// Tab / Shift+Tab step through them in order, and Enter or Space presses the focused one.

import { drawText, measureText, type Input } from '@games/engine';

export interface ButtonOpts {
  selected?: boolean;
  disabled?: boolean;
  icon?: HTMLCanvasElement;
  iconScale?: number;
  color?: string;
  align?: 'left' | 'center';
}

interface Item {
  x: number; y: number; w: number; h: number;
  label: string;
  hover: boolean;
  focus: boolean;
  o: ButtonOpts;
}

const keyOf = (x: number, y: number, w: number, h: number) => `${x},${y},${w},${h}`;

export class UI {
  private items: Item[] = [];
  private drawn: Item[] = [];
  /** The keyboard-focused button (by its position, so a changing label keeps focus). */
  private focusKey: string | null = null;
  private manualFrame = false;
  private lastMx = -1;
  private lastMy = -1;
  private moved = false;

  constructor(private input: Input) {}

  begin() {
    this.items = [];
    this.manualFrame = false;
    const m = this.input.mouse;
    this.moved = m.x !== this.lastMx || m.y !== this.lastMy;
    this.lastMx = m.x;
    this.lastMy = m.y;
    // the mouse takes over again as soon as it moves
    if (this.moved && this.lastMx >= 0) this.focusKey = null;
  }

  /** Did the mouse move this frame? (Hover should only steal a keyboard selection when it does.) */
  mouseMoved(): boolean {
    return this.moved;
  }

  /** This frame the scene drives its buttons with its own keys: no keyboard focus moves or presses. */
  manual() {
    this.manualFrame = true;
    this.focusKey = null;
  }

  /** Is a button focused from the keyboard? (Scenes give Enter its own meaning only when not.) */
  hasFocus(): boolean {
    return this.focusKey !== null;
  }

  /** Put keyboard focus on the button at this spot. */
  focusOn(x: number, y: number, w: number, h: number) {
    this.focusKey = keyOf(x, y, w, h);
  }

  /** Is this button the keyboard-focused one? */
  isFocused(x: number, y: number, w: number, h: number): boolean {
    return this.focusKey === keyOf(x, y, w, h);
  }

  end() {
    if (!this.manualFrame) this.navigate();
    this.drawn = this.items;
  }

  private navigate() {
    const input = this.input;
    const live = this.items.filter((it) => !it.o.disabled);
    if (!live.length) {
      this.focusKey = null;
      return;
    }
    const tab = input.wasPressed('Tab');
    const back = tab && input.isDown('ShiftLeft', 'ShiftRight');
    const dirs: [string, number, number][] = [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]];
    const dir = dirs.find(([code]) => input.wasPressed(code));
    if (!tab && !dir) return;
    const cur = live.findIndex((it) => keyOf(it.x, it.y, it.w, it.h) === this.focusKey);
    let next: Item | undefined;
    if (cur < 0) next = live.find((it) => it.o.selected) ?? live[0];
    else if (tab) next = live[(cur + (back ? live.length - 1 : 1)) % live.length];
    else {
      // the nearest button whose centre lies that way, favouring ones straight ahead
      const [, dx, dy] = dir!;
      const c = live[cur];
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      let best = Infinity;
      for (const it of live) {
        if (it === c) continue;
        const ox = it.x + it.w / 2 - cx, oy = it.y + it.h / 2 - cy;
        const along = ox * dx + oy * dy, across = Math.abs(ox * dy - oy * dx);
        if (along <= 0) continue;
        const score = along + across * 2.5;
        if (score < best) [best, next] = [score, it];
      }
    }
    if (next) this.focusKey = keyOf(next.x, next.y, next.w, next.h);
  }

  hover(x: number, y: number, w: number, h: number): boolean {
    const m = this.input.mouse;
    return m.x >= x && m.y >= y && m.x < x + w && m.y < y + h;
  }

  button(x: number, y: number, w: number, h: number, label: string, o: ButtonOpts = {}): boolean {
    const hover = this.hover(x, y, w, h);
    const focus = !this.manualFrame && this.focusKey === keyOf(x, y, w, h);
    this.items.push({ x, y, w, h, label, hover, focus, o });
    if (o.disabled) return false;
    const m = this.input.mouse;
    if (m.pressed && m.px >= x && m.py >= y && m.px < x + w && m.py < y + h) return true;
    return focus && this.input.wasPressed('Enter', 'NumpadEnter', 'Space');
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const it of this.drawn) {
      drawButton(ctx, it.x, it.y, it.w, it.h, it.label, it.hover || it.focus, it.o);
      if (it.focus) {
        // a gold ring round the keyboard-focused button
        ctx.strokeStyle = '#ffe080';
        ctx.lineWidth = 1;
        ctx.strokeRect(it.x - 1.5, it.y - 1.5, it.w + 3, it.h + 3);
      }
    }
  }
}

export function bevel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, light = '#6a6a76', dark = '#08080c') {
  ctx.fillStyle = dark;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = light;
  ctx.fillRect(x, y, w - 1, h - 1);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.85) {
  ctx.fillStyle = `rgba(10,10,18,${alpha})`;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#5a5a66';
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x + w - 1, y, 1, h);
}

export function drawButton(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, hover: boolean, o: ButtonOpts) {
  const fill = o.disabled ? '#24242a' : o.selected ? '#6a5418' : hover ? '#4a4a5a' : '#32323c';
  bevel(ctx, x, y, w, h, fill, o.selected ? '#d8b040' : '#6a6a76');
  let tx = x + w / 2;
  if (o.icon) {
    const s = o.iconScale ?? 1;
    const iw = o.icon.width * s, ih = o.icon.height * s;
    const ix = label ? x + 4 : x + (w - iw) / 2;
    ctx.drawImage(o.icon, Math.round(ix), Math.round(y + (h - ih) / 2), iw, ih);
    if (label) tx = x + 6 + iw + (w - iw - 6) / 2;
  }
  if (label) {
    const color = o.disabled ? '#5a5a62' : o.color ?? (o.selected ? '#fff4c0' : hover ? '#ffffff' : '#d8d8e0');
    const align = o.align ?? 'center';
    drawText(ctx, label, align === 'left' ? x + 6 : tx, y + Math.floor((h - 7) / 2), { color, align, shadow: '#000' });
  }
}

/** Big chunky title text with a gold gradient, built from the bitmap font. */
export function titleText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale: number, colors = ['#fff4a0', '#ffc020', '#c06a00']) {
  const w = measureText(text, scale);
  const left = Math.round(x - w / 2);
  drawText(ctx, text, left + scale, y + scale, { color: '#1a0e00', shadow: null, scale });
  drawText(ctx, text, left, y, { color: colors[2], shadow: null, scale });
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, y, w, Math.ceil(7 * scale * 0.62));
  ctx.clip();
  drawText(ctx, text, left, y, { color: colors[1], shadow: null, scale });
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, y, w, Math.ceil(7 * scale * 0.3));
  ctx.clip();
  drawText(ctx, text, left, y, { color: colors[0], shadow: null, scale });
  ctx.restore();
}
