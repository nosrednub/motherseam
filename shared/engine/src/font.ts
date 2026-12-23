// 5x7 bitmap pixel font. Each glyph is 7 rows of 5-bit masks (MSB = leftmost pixel).

import { makeCanvas } from './screen';

const GLYPHS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [31, 2, 4, 2, 1, 17, 14], '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  ':': [0, 12, 12, 0, 12, 12, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '-': [0, 0, 0, 31, 0, 0, 0],
  '+': [0, 4, 4, 31, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16], '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0], '<': [2, 4, 8, 16, 8, 4, 2],
  '>': [8, 4, 2, 1, 2, 4, 8], '%': [24, 25, 2, 4, 8, 19, 3], '#': [10, 10, 31, 10, 31, 10, 10],
  '=': [0, 0, 31, 0, 31, 0, 0], _: [0, 0, 0, 0, 0, 0, 31], '*': [0, 4, 21, 14, 21, 4, 0],
  '"': [10, 10, 0, 0, 0, 0, 0], '[': [14, 8, 8, 8, 8, 8, 14], ']': [14, 2, 2, 2, 2, 2, 14],
  '^': [4, 10, 17, 0, 0, 0, 0], '|': [4, 4, 4, 4, 4, 4, 4], '~': [0, 0, 8, 21, 2, 0, 0],
  '$': [4, 15, 20, 14, 5, 30, 4], '@': [14, 17, 23, 21, 23, 16, 14], '&': [12, 18, 20, 8, 21, 18, 13],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

const cache = new Map<string, HTMLCanvasElement>();

function glyphSheet(color: string): HTMLCanvasElement {
  let sheet = cache.get(color);
  if (sheet) return sheet;
  const keys = Object.keys(GLYPHS);
  sheet = makeCanvas(keys.length * GLYPH_W, GLYPH_H);
  const c = sheet.getContext('2d')!;
  c.fillStyle = color;
  keys.forEach((k, i) => {
    const rows = GLYPHS[k];
    for (let y = 0; y < GLYPH_H; y++)
      for (let x = 0; x < GLYPH_W; x++) if (rows[y] & (1 << (GLYPH_W - 1 - x))) c.fillRect(i * GLYPH_W + x, y, 1, 1);
  });
  cache.set(color, sheet);
  return sheet;
}

const INDEX = new Map(Object.keys(GLYPHS).map((k, i) => [k, i]));

export interface TextOpts {
  color?: string;
  shadow?: string | null;
  align?: 'left' | 'center' | 'right';
  scale?: number;
  spacing?: number;
}

export function measureText(text: string, scale = 1, spacing = 1): number {
  if (!text.length) return 0;
  return (text.length * (GLYPH_W + spacing) - spacing) * scale;
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts: TextOpts = {}) {
  const { color = '#fff', shadow = '#000', align = 'left', scale = 1, spacing = 1 } = opts;
  const up = text.toUpperCase();
  const w = measureText(up, scale, spacing);
  let ox = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  const oy = Math.round(y);
  if (shadow) drawRun(ctx, up, ox + scale, oy + scale, shadow, scale, spacing);
  drawRun(ctx, up, ox, oy, color, scale, spacing);
}

function drawRun(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, scale: number, spacing: number) {
  const sheet = glyphSheet(color);
  for (const ch of text) {
    const i = INDEX.get(ch);
    if (i !== undefined) ctx.drawImage(sheet, i * GLYPH_W, 0, GLYPH_W, GLYPH_H, x, y, GLYPH_W * scale, GLYPH_H * scale);
    x += (GLYPH_W + spacing) * scale;
  }
}
