// Procedural pixel art: every tile, cube, character and item is drawn in code from the
// world palette, so there are no image files to manage.

import { hash3 } from '@games/engine';
import { T, type Theme } from '../core/level';
import { PALETTES, type Palette } from './palette';
import { Pix, hex, shade, mix, flipCanvas, type RGBA } from './pix';

export const CELL = 16;
/** Colors for trigger channels 0-3: a lever, switch or plate shares its color with the blocks it controls. */
export const CHANNEL_COLORS = ['#ffd040', '#40e0ff', '#ff60d0', '#70ff70'];
const SOLID_TILES = [T.BRICK, T.STONE, T.WOOD, T.CRUMBLE, T.TRAP] as const;

export interface CharSet {
  [anim: string]: { right: HTMLCanvasElement[]; left: HTMLCanvasElement[] };
}

export interface Art {
  theme: Theme;
  pal: Palette;
  face: Record<number, HTMLCanvasElement[]>; // side-view block faces (variants)
  lip: Record<number, HTMLCanvasElement>; // 16x8: top surface + overhang, drawn 4px above a block
  cube: Record<number, HTMLCanvasElement[]>; // iso cubes with exposed top
  cubeBare: Record<number, HTMLCanvasElement[]>; // iso cubes with something stacked on top
  ladder: HTMLCanvasElement;
  rope: HTMLCanvasElement;
  chain: HTMLCanvasElement;
  fan: HTMLCanvasElement[];
  fanCube: HTMLCanvasElement[];
  jet: HTMLCanvasElement[]; // idle, hot
  jetCube: HTMLCanvasElement[];
  lava: HTMLCanvasElement[];
  lavaCube: HTMLCanvasElement[];
  exitClosed: HTMLCanvasElement;
  exitOpen: HTMLCanvasElement[];
  gold: HTMLCanvasElement[];
  flame: HTMLCanvasElement[];
  rock: HTMLCanvasElement[];
  runner: CharSet;
  wardens: CharSet[];
}

const cache = new Map<Theme, Art>();

export function getArt(theme: Theme): Art {
  let a = cache.get(theme);
  if (!a) {
    a = buildArt(theme);
    cache.set(theme, a);
  }
  return a;
}

// ---------------------------------------------------------------------------------------------
// Face textures (16x16)

function noisy(c: RGBA, x: number, y: number, seed: number, amt: number): RGBA {
  return shade(c, (hash3(x, y, seed) - 0.5) * amt);
}

function brickFace(pal: Palette, seed: number, crumble = false): Pix {
  const p = new Pix(16, 16);
  p.rect(0, 0, 16, 16, pal.mortar);
  for (let r = 0; r < 4; r++) {
    const off = r % 2 ? 4 : 0;
    for (let bx = -off; bx < 16; bx += 8) {
      const tone = hash3(bx, r, seed, 3);
      const base = tone < 0.33 ? pal.brick[1] : tone < 0.8 ? mix(pal.brick[1], pal.brick[2], 0.4) : pal.brick[2];
      for (let y = r * 4 + 1; y < r * 4 + 4; y++)
        for (let x = bx + 1; x < bx + 8; x++) {
          if (x < 0 || x > 15) continue;
          let c = noisy(base, x, y, seed, 0.18);
          if (y === r * 4 + 1) c = mix(c, pal.brick[3], 0.45);
          if (y === r * 4 + 3) c = mix(c, pal.brick[0], 0.4);
          if (x === bx + 1) c = mix(c, pal.brick[3], 0.25);
          p.set(x, y, c);
        }
    }
  }
  if (crumble) {
    const dark = shade(pal.mortar, -0.3);
    let x = 3 + Math.floor(hash3(seed, 1, 1) * 4), y = 0;
    while (y < 16) {
      p.set(x, y, dark);
      y++;
      x += Math.floor(hash3(x, y, seed) * 3) - 1;
    }
    x = 10 + Math.floor(hash3(seed, 2, 2) * 4);
    for (y = 4; y < 14; y++) {
      p.set(x, y, dark);
      x += Math.floor(hash3(x, y, seed + 9) * 3) - 1;
    }
    for (let k = 0; k < 6; k++) p.set(Math.floor(hash3(k, seed, 5) * 16), Math.floor(hash3(seed, k, 6) * 16), pal.mortar);
  }
  return p;
}

function stoneFace(pal: Palette, theme: Theme, seed: number): Pix {
  const p = new Pix(16, 16);
  const [dk, base, lt, hi] = pal.stone;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const n = hash3(x >> 1, y >> 1, seed);
      p.set(x, y, noisy(n < 0.3 ? mix(base, dk, 0.25) : n > 0.8 ? mix(base, lt, 0.4) : base, x, y, seed + 1, 0.12));
    }
  for (let i = 0; i < 16; i++) {
    p.set(i, 0, hi); p.set(0, i, mix(lt, hi, 0.5));
    p.set(i, 15, dk); p.set(15, i, dk);
    p.set(i, 1, mix(p.get(i, 1), lt, 0.5)); p.set(14, i, mix(p.get(14, i), dk, 0.5));
  }
  const acc = pal.accent;
  if (theme === 'jungle') {
    // carved glyph
    const g = mix(base, dk, 0.7);
    for (let i = 4; i < 12; i++) { p.set(i, 4, g); p.set(i, 11, g); p.set(4, i, g); p.set(11, i, g); }
    p.rect(7, 7, 2, 2, g);
    p.set(6, 5, mix(base, hi, 0.5)); p.set(9, 5, mix(base, hi, 0.5));
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(hash3(k, seed, 1) * 16), y = Math.floor(hash3(seed, k, 2) * 6) + (k % 2 ? 10 : 0);
      p.set(x, y, k % 3 ? acc : shade(acc, 0.3));
    }
  } else if (theme === 'temple') {
    for (let x = 1; x < 15; x++) { p.set(x, 7, mix(base, dk, 0.5)); p.set(x, 8, mix(base, hi, 0.3)); }
    p.set(4, 4, dk); p.set(11, 11, dk);
  } else if (theme === 'foundry') {
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
      p.set(x, y, hi); p.set(x + 1, y + 1, dk); p.set(x + 1, y, lt);
    }
    for (let y = 3; y < 13; y += 2) for (let x = 4; x < 12; x++) p.set(x, y, mix(p.get(x, y), lt, 0.15));
  } else {
    for (let k = 0; k < 3; k++) {
      let x = Math.floor(hash3(k, seed, 4) * 12) + 2;
      for (let y = 2; y < 14; y++) {
        p.set(x, y, mix(p.get(x, y), hi, 0.5));
        if (hash3(x, y, seed + k) > 0.6) x += 1;
      }
    }
    p.set(Math.floor(hash3(seed, 9, 9) * 12) + 2, Math.floor(hash3(9, seed, 9) * 12) + 2, hex('#ffffff'));
  }
  return p;
}

function woodFace(pal: Palette, seed: number): Pix {
  const p = new Pix(16, 16);
  const wood = [hex('#5a3418'), hex('#8a5428'), hex('#b07038'), hex('#d09050')];
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const plank = Math.floor(x / 4);
      let c = noisy(wood[1 + (plank % 2)], x, y, seed, 0.15);
      if (x % 4 === 3) c = wood[0];
      p.set(x, y, c);
    }
  for (let i = 0; i < 16; i++) {
    p.set(i, 0, wood[3]); p.set(i, 15, wood[0]); p.set(0, i, wood[3]); p.set(15, i, wood[0]);
    p.set(i, 1, wood[2]); p.set(1, i, wood[2]);
    p.set(i, i, wood[3]); p.set(i, Math.min(15, i + 1), wood[0]);
  }
  void pal;
  return p;
}

/** Top surface texture (16x16) used for iso cube tops. */
function topTex(pal: Palette, theme: Theme, tile: number, seed: number): Pix {
  const p = new Pix(16, 16);
  const [a, b, c] = tile === T.WOOD ? [hex('#7a4a22'), hex('#a06630'), hex('#c88a48')] : pal.top;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const n = hash3(x, y, seed);
      let col = n < 0.25 ? a : n > 0.8 ? c : b;
      if (theme === 'temple' || (theme === 'foundry' && tile !== T.WOOD)) {
        // flagstones / plates
        if (x % 8 === 0 || y % 8 === 0) col = shade(a, -0.15);
        else col = noisy(b, x, y, seed, 0.12);
      }
      if (tile === T.WOOD && x % 4 === 3) col = shade(a, -0.3);
      p.set(x, y, col);
    }
  if (tile === T.BRICK || tile === T.TRAP || tile === T.CRUMBLE) {
    // let the brick pattern peek through so diggable blocks read differently
    for (let x = 0; x < 16; x++) { p.set(x, 0, mix(p.get(x, 0), pal.mortar, 0.6)); }
    for (let y = 0; y < 16; y++) { p.set(0, y, mix(p.get(0, y), pal.mortar, 0.6)); p.set(8, y, mix(p.get(8, y), pal.mortar, 0.35)); }
    for (let x = 0; x < 16; x++) p.set(x, 8, mix(p.get(x, 8), pal.mortar, 0.35));
  }
  if (tile === T.CRUMBLE) for (let k = 0; k < 8; k++) p.set(Math.floor(hash3(k, seed, 3) * 16), Math.floor(hash3(seed, k, 3) * 16), pal.mortar);
  if (theme === 'foundry' && tile === T.STONE) {
    // hazard stripes along one edge
    for (let y = 0; y < 16; y++) for (let x = 0; x < 3; x++) p.set(x, y, (x + y) % 4 < 2 ? pal.accent : hex('#202020'));
  }
  return p;
}

/** 16x8 lip: rows 0-3 are the top surface seen at an angle, rows 4-7 an overhang (grass, snow). */
function lipTex(pal: Palette, theme: Theme, tile: number, seed: number): Pix {
  const p = new Pix(16, 8);
  const [a, b, c] = tile === T.WOOD ? [hex('#7a4a22'), hex('#a06630'), hex('#d09050')] : pal.top;
  for (let x = 0; x < 16; x++) {
    p.set(x, 0, shade(a, -0.1));
    p.set(x, 1, noisy(a, x, 1, seed, 0.2));
    p.set(x, 2, noisy(b, x, 2, seed, 0.2));
    p.set(x, 3, c);
  }
  if (theme === 'foundry' && tile === T.STONE) for (let x = 0; x < 16; x++) for (let y = 1; y < 3; y++) p.set(x, y, (x + y) % 4 < 2 ? pal.accent : hex('#202020'));
  if (theme === 'jungle' || theme === 'frost') {
    for (let x = 0; x < 16; x++) {
      const len = Math.floor(hash3(x, seed, 8) * (theme === 'jungle' ? 4 : 3));
      for (let y = 0; y < len; y++) p.set(x, 4 + y, y === len - 1 ? a : b);
      if (theme === 'jungle' && hash3(x, seed, 4) > 0.8) { p.set(x, 0, c); p.set(x, 0, b); }
    }
  }
  if (tile === T.BRICK || tile === T.TRAP || tile === T.CRUMBLE) for (let x = 0; x < 16; x += 8) p.set(x, 1, pal.mortar);
  return p;
}

// ---------------------------------------------------------------------------------------------
// Iso cubes (32x32): top diamond 32x16, two side faces 16 tall

function isoCube(top: Pix, face: Pix, opts: { outline?: RGBA; edge?: RGBA; alpha?: number } = {}): HTMLCanvasElement {
  const p = new Pix(32, 32);
  const a = opts.alpha ?? 255;
  const withA = (c: RGBA): RGBA => [c[0], c[1], c[2], Math.round((c[3] * a) / 255)];
  for (let py = 0; py < 32; py++)
    for (let px = 0; px < 32; px++) {
      const cx = px + 0.5, cy = py + 0.5;
      // top
      const ta = (cx - 16) / 16, tb = cy / 8;
      const wx = (ta + tb) / 2, wz = (tb - ta) / 2;
      if (wx >= 0 && wx < 1 && wz >= 0 && wz < 1) {
        p.set(px, py, withA(top.get(Math.floor(wx * 16), Math.floor(wz * 16))));
        continue;
      }
      if (px < 16) {
        const v = cy - (8 + cx * 0.5);
        if (v >= 0 && v < 16) p.set(px, py, withA(shade(face.get(Math.floor(cx), Math.floor(v)), -0.18)));
      } else {
        const v = cy - (16 - (cx - 16) * 0.5);
        if (v >= 0 && v < 16) p.set(px, py, withA(shade(face.get(Math.floor(cx - 16), Math.floor(v)), -0.4)));
      }
    }
  if (opts.edge) {
    // highlight the front edges of the top face
    for (let x = 0; x < 16; x++) {
      p.set(x, 8 + Math.floor(x / 2), withA(opts.edge));
      p.set(31 - x, 8 + Math.floor(x / 2), withA(shade(opts.edge, -0.15)));
    }
  }
  if (opts.outline) {
    const o = withA(opts.outline);
    const edge: [number, number][] = [];
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        if (!p.alpha(x, y)) continue;
        if (!p.alpha(x - 1, y) || !p.alpha(x + 1, y) || !p.alpha(x, y - 1) || !p.alpha(x, y + 1)) edge.push([x, y]);
      }
    for (const [x, y] of edge) p.set(x, y, mix(p.get(x, y), o, 0.55));
    for (let y = 16; y < 32; y++) p.set(15, y, mix(p.get(15, y), o, 0.35));
  }
  return p.canvas();
}

function overhangFace(face: Pix, lip: Pix): Pix {
  const p = new Pix(16, 16);
  p.d.set(face.d);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) if (lip.alpha(x, 4 + y)) p.set(x, y, lip.get(x, 4 + y));
  return p;
}

// ---------------------------------------------------------------------------------------------
// Props

function ladderSprite(pal: Palette): HTMLCanvasElement {
  const p = new Pix(16, 16);
  const [rail, dk] = pal.ladder;
  for (let y = 0; y < 16; y++) {
    p.set(2, y, shade(rail, 0.25)); p.set(3, y, rail); p.set(4, y, dk);
    p.set(11, y, shade(rail, 0.25)); p.set(12, y, rail); p.set(13, y, dk);
  }
  for (let y = 2; y < 16; y += 4) {
    for (let x = 5; x < 11; x++) { p.set(x, y, rail); p.set(x, y + 1, dk); }
  }
  return p.canvas();
}

function ropeSprite(pal: Palette, metal: boolean): HTMLCanvasElement {
  const p = new Pix(16, 16);
  const [c, dk] = metal ? [hex('#b8c0c8'), hex('#4a5058')] : pal.rope;
  for (let x = 0; x < 16; x++) {
    if (metal) {
      const link = x % 4;
      p.set(x, 2, link === 0 || link === 3 ? dk : c);
      p.set(x, 3, link === 1 || link === 2 ? shade(c, 0.3) : dk);
      p.set(x, 4, link === 0 || link === 3 ? dk : c);
    } else {
      p.set(x, 2, x % 3 === 0 ? shade(c, 0.3) : c);
      p.set(x, 3, x % 3 === 1 ? dk : c);
      p.set(x, 4, dk);
      if (pal.title === 'Jungle Ruins' && hash3(x, 2, 2) > 0.75) { p.set(x, 5, c); p.set(x, 6, dk); }
    }
  }
  return p.canvas();
}

function fanFrames(): Pix[] {
  const out: Pix[] = [];
  for (let f = 0; f < 4; f++) {
    const p = new Pix(16, 16);
    const [dk, base, lt, hi] = [hex('#4a5058'), hex('#7c848e'), hex('#a8b0ba'), hex('#dfe6ee')];
    p.rect(0, 0, 16, 16, base);
    for (let i = 0; i < 16; i++) { p.set(i, 0, hi); p.set(0, i, lt); p.set(i, 15, dk); p.set(15, i, dk); }
    for (let y = 2; y < 14; y++)
      for (let x = 2; x < 14; x++) {
        const dx = x - 7.5, dy = y - 7.5;
        const r = Math.hypot(dx, dy);
        if (r < 6) {
          const ang = Math.atan2(dy, dx) + (f * Math.PI) / 8;
          const blade = Math.sin(ang * 3) > 0.2;
          p.set(x, y, r < 1.5 ? hi : blade ? lt : hex('#1a1c20'));
        }
        if (r >= 6 && r < 7) p.set(x, y, dk);
      }
    out.push(p);
  }
  return out;
}

function jetFrames(pal: Palette): Pix[] {
  return [0, 1].map((hot) => {
    const p = new Pix(16, 16);
    const [dk, base, lt, hi] = [hex('#3a3e44'), hex('#6c737c'), hex('#9aa2ac'), hex('#cfd6de')];
    p.rect(0, 0, 16, 16, base);
    for (let i = 0; i < 16; i++) { p.set(i, 0, hi); p.set(0, i, lt); p.set(i, 15, dk); p.set(15, i, dk); }
    for (let y = 10; y < 15; y++) for (let x = 1; x < 15; x++) p.set(x, y, (x + y) % 4 < 2 ? pal.accent : hex('#202020'));
    const glow = hot ? hex('#ff8a20') : hex('#1a1a1a');
    p.rect(5, 1, 6, 6, dk);
    p.rect(6, 2, 4, 4, glow);
    if (hot) p.rect(7, 3, 2, 2, hex('#ffe080'));
    return p;
  });
}

function lavaFrames(): Pix[] {
  const out: Pix[] = [];
  const cols = [hex('#a01a04'), hex('#e04a0a'), hex('#ff8a1a'), hex('#ffd060')];
  for (let f = 0; f < 4; f++) {
    const p = new Pix(16, 16);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const v = Math.sin((x + f * 4) * 0.7) * 0.5 + Math.sin((y * 0.9 + x * 0.3 - f * 1.5)) * 0.5 + hash3(x, y, f) * 0.6;
        p.set(x, y, cols[Math.max(0, Math.min(3, Math.floor(v + 1.4)))]);
      }
    out.push(p);
  }
  return out;
}

function goldFrames(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  const [dk, mid, lt, hi] = [hex('#8a5a00'), hex('#e0a010'), hex('#ffd030'), hex('#fff8c0')];
  for (let f = 0; f < 6; f++) {
    const p = new Pix(12, 12);
    // a small gold cube: top diamond rows 2-5, sides rows 5-10
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const ta = (cx - 6) / 5, tb = (cy - 1) / 2.6;
        const wx = (ta + tb) / 2, wz = (tb - ta) / 2;
        if (wx >= 0 && wx < 1 && wz >= 0 && wz < 1) { p.set(x, y, wx + wz < 0.5 ? hi : lt); continue; }
        if (cx >= 1 && cx < 6) {
          const v = cy - (3.6 + (cx - 1) * 0.52);
          if (v >= 0 && v < 5) p.set(x, y, v < 1 ? lt : mid);
        } else if (cx >= 6 && cx < 11) {
          const v = cy - (6.2 - (cx - 6) * 0.52);
          if (v >= 0 && v < 5) p.set(x, y, v < 1 ? mid : dk);
        }
      }
    p.outline(hex('#3a2000'));
    if (f < 3) {
      const sx = [3, 6, 8][f], sy = [3, 2, 5][f];
      p.set(sx, sy, hex('#ffffff'));
      p.set(sx - 1, sy, hex('#fff8c0', 160)); p.set(sx + 1, sy, hex('#fff8c0', 160));
      p.set(sx, sy - 1, hex('#fff8c0', 160)); p.set(sx, sy + 1, hex('#fff8c0', 160));
    }
    out.push(p.canvas());
  }
  return out;
}

function flameFrames(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  const cols = [hex('#c02a08', 220), hex('#ff6a10'), hex('#ffb020'), hex('#fff0a0')];
  for (let f = 0; f < 4; f++) {
    const p = new Pix(16, 20);
    for (let x = 0; x < 16; x++) {
      const center = 1 - Math.abs(x - 7.5) / 8;
      const hgt = Math.floor(center * 14 + hash3(x, f, 3) * 7);
      for (let y = 0; y < hgt; y++) {
        const t = y / Math.max(1, hgt);
        const heat = center * (1 - t) * 3.2;
        const c = cols[Math.max(0, Math.min(3, Math.floor(heat)))];
        p.set(x, 19 - y, c);
      }
    }
    out.push(p.canvas());
  }
  return out;
}

function exitSprites(pal: Palette): [HTMLCanvasElement, HTMLCanvasElement[]] {
  const frame = (p: Pix) => {
    const [dk, base, lt] = pal.stone;
    for (let y = 2; y < 24; y++) {
      for (const x of [1, 2, 13, 14]) p.set(x, y, x === 1 || x === 13 ? lt : base);
      p.set(3, y, dk); p.set(15, y, dk);
    }
    for (let x = 1; x < 15; x++) { p.set(x, 1, lt); p.set(x, 2, base); p.set(x, 3, dk); }
    p.rect(6, 0, 4, 2, pal.accent);
  };
  const closed = new Pix(16, 24);
  frame(closed);
  for (let y = 4; y < 24; y++) for (let x = 4; x < 13; x++) closed.set(x, y, hex('#141018'));
  for (let y = 6; y < 24; y += 4) for (let x = 4; x < 13; x++) closed.set(x, y, hex('#3a3040'));
  const opens: HTMLCanvasElement[] = [];
  for (let f = 0; f < 6; f++) {
    const p = new Pix(16, 24);
    frame(p);
    for (let y = 4; y < 24; y++)
      for (let x = 4; x < 13; x++) {
        const dx = x - 8, dy = (y - 14) * 0.5;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx) + f * 0.5 - r * 0.8;
        const v = (Math.sin(ang * 3) + 1) / 2;
        p.set(x, y, mix(mix(hex('#2a6aff'), hex('#a8f0ff'), v), hex('#ffffff'), Math.max(0, 1 - r / 3)));
      }
    opens.push(p.canvas());
  }
  return [closed.canvas(), opens];
}

function rockSprites(pal: Palette, theme: Theme): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  for (let v = 0; v < 4; v++) {
    const p = new Pix(32, 34);
    const depth = 10 + Math.floor(hash3(v, 1, 1) * 18);
    for (let y = 0; y < 34; y++)
      for (let x = 0; x < 32; x++) {
        // bottom diamond of the cube is the top of the rock
        const cx = x + 0.5, cy = y + 0.5;
        const half = Math.abs(cx - 16);
        const topY = 8 - half / 2; // diamond upper outline
        const t = (cy - topY) / depth;
        const width = 16 * (1 - Math.pow(Math.max(0, cy - 8) / depth, 1.4));
        if (cy < topY || half > width || cy > 8 + depth) continue;
        const n = hash3(x >> 1, y >> 1, v + 20);
        let c = n < 0.3 ? pal.rock[0] : n > 0.75 ? pal.rock[2] : pal.rock[1];
        if (cx > 16) c = shade(c, -0.25);
        if (t > 0.7) c = shade(c, -0.2);
        p.set(x, y, c);
      }
    if (theme === 'jungle') {
      for (let k = 0; k < 4; k++) {
        const x = 4 + Math.floor(hash3(k, v, 5) * 24);
        const len = 6 + Math.floor(hash3(v, k, 6) * 14);
        for (let y = 6; y < 6 + len && y < 34; y++) p.set(x + (y % 5 === 0 ? 1 : 0), y, y % 3 ? pal.top[0] : pal.top[1]);
      }
    }
    out.push(p.canvas());
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Characters: a tiny skeleton posed per frame, then outlined.

type Pt = [number, number];
interface Pose {
  head: Pt;
  sh: Pt;
  hip: Pt;
  arms: [Pt, Pt, Pt, Pt]; // back elbow, back hand, front elbow, front hand
  legs: [Pt, Pt, Pt, Pt]; // back knee, back foot, front knee, front foot
  face?: 'side' | 'back' | 'front';
}

const POSES: Record<string, Pose[]> = {
  stand: [{ head: [7, 1], sh: [8, 5], hip: [8, 10], arms: [[7, 7], [7, 9], [9, 7], [9, 9]], legs: [[7, 12], [7, 15], [9, 12], [9, 15]] }],
  run: [
    { head: [8, 2], sh: [9, 6], hip: [8, 10], arms: [[10, 7], [12, 8], [7, 7], [6, 9]], legs: [[6, 12], [4, 14], [10, 12], [11, 15]] },
    { head: [8, 1], sh: [9, 5], hip: [8, 10], arms: [[9, 7], [10, 9], [8, 7], [8, 9]], legs: [[8, 12], [7, 15], [10, 11], [9, 13]] },
    { head: [8, 2], sh: [9, 6], hip: [8, 10], arms: [[7, 7], [6, 9], [10, 7], [12, 8]], legs: [[10, 12], [11, 15], [6, 12], [4, 14]] },
    { head: [8, 1], sh: [9, 5], hip: [8, 10], arms: [[8, 7], [8, 9], [9, 7], [10, 9]], legs: [[10, 11], [9, 13], [8, 12], [7, 15]] },
  ],
  climb: [
    { head: [6, 1], sh: [8, 5], hip: [8, 10], arms: [[5, 5], [5, 2], [11, 6], [11, 4]], legs: [[6, 12], [6, 14], [10, 13], [10, 15]], face: 'back' },
    { head: [6, 2], sh: [8, 6], hip: [8, 10], arms: [[5, 6], [5, 4], [11, 5], [11, 2]], legs: [[6, 13], [6, 15], [10, 12], [10, 14]], face: 'back' },
  ],
  bar: [
    { head: [7, 4], sh: [8, 8], hip: [8, 12], arms: [[7, 5], [7, 2], [10, 5], [10, 2]], legs: [[7, 14], [7, 15], [9, 14], [10, 15]] },
    { head: [7, 4], sh: [8, 8], hip: [8, 12], arms: [[6, 5], [5, 2], [10, 5], [11, 2]], legs: [[7, 14], [6, 15], [9, 14], [9, 15]] },
  ],
  fall: [
    { head: [7, 2], sh: [8, 6], hip: [8, 10], arms: [[5, 5], [4, 2], [11, 5], [12, 2]], legs: [[6, 13], [5, 15], [10, 13], [11, 15]], face: 'front' },
    { head: [7, 2], sh: [8, 6], hip: [8, 10], arms: [[5, 4], [4, 3], [11, 4], [12, 3]], legs: [[6, 13], [6, 15], [10, 13], [10, 15]], face: 'front' },
  ],
  dig: [{ head: [8, 4], sh: [8, 8], hip: [7, 11], arms: [[9, 9], [11, 11], [10, 9], [13, 12]], legs: [[5, 13], [5, 15], [10, 13], [10, 15]] }],
  swim: [
    { head: [11, 6], sh: [10, 9], hip: [5, 9], arms: [[12, 7], [14, 6], [12, 11], [14, 11]], legs: [[3, 9], [1, 8], [3, 11], [1, 12]] },
    { head: [11, 6], sh: [10, 9], hip: [5, 9], arms: [[12, 8], [14, 9], [12, 10], [14, 12]], legs: [[3, 10], [1, 11], [3, 10], [1, 9]] },
  ],
};

interface Look {
  skin: RGBA;
  hair: RGBA;
  shirt: RGBA;
  pants: RGBA;
  boots: RGBA;
  /** A warden: a carved stone mask over a coat of this color, carrying a lantern. */
  robe?: RGBA;
  eyes?: RGBA;
}

function drawChar(pose: Pose, look: Look): HTMLCanvasElement {
  const p = new Pix(18, 18);
  const o = 1; // margin for outline
  const L = (a: Pt, b: Pt, c: RGBA, th = 1) => p.line(a[0] + o, a[1] + o, b[0] + o, b[1] + o, c, th);
  const back = (c: RGBA) => shade(c, -0.28);
  const [be, bh, fe, fh] = pose.arms;
  const [bk, bf, fk, ff] = pose.legs;
  const armC = look.robe ?? look.shirt;
  // back limbs
  L(pose.sh, be, back(armC)); L(be, bh, back(armC));
  p.set(bh[0] + o, bh[1] + o, back(look.robe ? look.robe : look.skin));
  if (look.robe) {
    L(pose.hip, bk, back(look.boots), 2); L(bk, bf, back(look.boots), 2);
  } else {
    L(pose.hip, bk, back(look.pants), 2); L(bk, bf, back(look.pants), 2);
    p.set(bf[0] + o, bf[1] + o, look.boots); p.set(bf[0] + o + 1, bf[1] + o, look.boots);
  }
  // torso
  L(pose.sh, pose.hip, look.robe ?? look.shirt, 3);
  if (look.robe) {
    // a short coat, split down the front with a stripe in the lantern's color
    const knees = Math.max(bk[1], fk[1]) - 1;
    for (let y = pose.hip[1]; y <= knees; y++) {
      const spread = 1;
      for (let x = pose.hip[0] - spread; x <= pose.hip[0] + spread + 1; x++) p.set(x + o, y + o, y === knees ? shade(look.robe, -0.3) : look.robe);
    }
  } else {
    p.set(pose.hip[0] + o, pose.hip[1] + o, look.pants);
    p.set(pose.hip[0] + o + 1, pose.hip[1] + o, look.pants);
  }
  // front leg
  if (look.robe) {
    L(fk, ff, look.boots, 2);
  } else {
    L(pose.hip, fk, look.pants, 2); L(fk, ff, look.pants, 2);
    p.set(ff[0] + o, ff[1] + o, look.boots); p.set(ff[0] + o + 1, ff[1] + o, look.boots);
  }
  // head 4x4
  const [hx, hy] = [pose.head[0] + o, pose.head[1] + o];
  if (look.robe) {
    // a square stone mask with a notched crown, wider than the shoulders
    const stone = hex('#b9b2a0'), dark = hex('#6e6858'), eye = look.eyes ?? hex('#ffe040');
    p.rect(hx - 1, hy, 6, 5, stone);
    p.rect(hx - 1, hy + 4, 6, 1, dark);
    p.set(hx - 1, hy - 1, stone); p.set(hx + 1, hy - 1, stone); p.set(hx + 2, hy - 1, stone); p.set(hx + 4, hy - 1, stone);
    if (pose.face === 'back') p.rect(hx, hy + 1, 4, 2, dark);
    else {
      p.rect(hx - 1, hy + 1, 6, 1, dark); // heavy brow
      if (pose.face === 'front') { p.set(hx, hy + 2, eye); p.set(hx + 3, hy + 2, eye); }
      else { p.set(hx + 1, hy + 2, eye); p.set(hx + 4, hy + 2, eye); }
    }
  } else {
    p.rect(hx, hy, 4, 4, look.skin);
    p.rect(hx, hy, 4, 1, look.hair);
    if (pose.face === 'back') p.rect(hx, hy, 4, 3, look.hair);
    else if (pose.face === 'front') { p.set(hx + 1, hy + 2, hex('#1a1020')); p.set(hx + 2, hy + 2, hex('#1a1020')); }
    else { p.set(hx, hy + 1, look.hair); p.set(hx + 3, hy + 2, hex('#1a1020')); }
  }
  // front arm
  L(pose.sh, fe, armC); L(fe, fh, armC);
  p.set(fh[0] + o, fh[1] + o, look.robe ? shade(look.robe, 0.2) : look.skin);
  // the lantern, in the hand you can see
  if (look.robe && pose.face !== 'back') p.rect(fh[0] + o, Math.min(16, fh[1] + o + 1), 2, 2, look.eyes ?? hex('#ffe040'));
  p.outline(hex('#0c0a14'));
  return p.canvas();
}

function buildChars(look: Look): CharSet {
  const set: CharSet = {};
  for (const [name, poses] of Object.entries(POSES)) {
    const right = poses.map((pose) => drawChar(pose, look));
    set[name] = { right, left: right.map(flipCanvas) };
  }
  return set;
}

const RUNNER: Look = {
  skin: hex('#f0b890'), hair: hex('#7a3a14'), shirt: hex('#f2f2f6'), pants: hex('#2f52c8'), boots: hex('#3a2418'),
};
/** Coat and lantern colors by warden kind (chaser, patrol, wanderer) — matches WARDEN_KINDS order. */
const WARDEN_ROBES: [string, string][] = [
  ['#3a2c3c', '#ff4030'], // dark hunter with red eyes
  ['#2f6ad8', '#ffe040'], // blue patroller
  ['#8a3ab8', '#ffe040'], // purple wanderer
];

// ---------------------------------------------------------------------------------------------

function buildArt(theme: Theme): Art {
  const pal = PALETTES[theme];
  const face: Record<number, HTMLCanvasElement[]> = {};
  const lip: Record<number, HTMLCanvasElement> = {};
  const cube: Record<number, HTMLCanvasElement[]> = {};
  const cubeBare: Record<number, HTMLCanvasElement[]> = {};
  const outline = shade(pal.stone[0], -0.6);

  for (const t of SOLID_TILES) {
    const faces: Pix[] = [];
    for (let v = 0; v < 4; v++) {
      const seed = t * 31 + v * 7 + 1;
      if (t === T.BRICK || t === T.TRAP) faces.push(brickFace(pal, t === T.TRAP ? 1 + v * 7 + 31 : seed));
      else if (t === T.CRUMBLE) faces.push(brickFace(pal, seed, true));
      else if (t === T.WOOD) faces.push(woodFace(pal, seed));
      else faces.push(stoneFace(pal, theme, seed));
    }
    face[t] = faces.map((f) => f.canvas());
    const lp = lipTex(pal, theme, t, t * 13 + 5);
    lip[t] = lp.canvas();
    cube[t] = faces.map((f, v) => isoCube(topTex(pal, theme, t, t * 17 + v), overhangFace(f, lp), { outline, edge: pal.top[2] }));
    cubeBare[t] = faces.map((f, v) => isoCube(topTex(pal, theme, t, t * 17 + v), f, { outline }));
  }

  // Devices: one variant per trigger channel, so linked things share a color
  const stoneSeed = T.STONE * 31 + 1;
  for (const t of [T.PHASE_ON, T.LEVER, T.SWITCH, T.PLATE, T.TRIPWIRE, T.SECRET]) {
    const faces: Pix[] = [];
    const tops: Pix[] = [];
    for (let ch = 0; ch < 4; ch++) {
      const col = hex(CHANNEL_COLORS[ch]);
      let f: Pix;
      let top = topTex(pal, theme, T.STONE, T.STONE * 17);
      if (t === T.PHASE_ON) {
        // a brick with glowing mortar in its channel's color
        f = brickFace({ ...pal, mortar: shade(col, -0.35) }, 900 + ch);
        top = topTex({ ...pal, mortar: shade(col, -0.35) }, theme, T.BRICK, 901 + ch);
      } else {
        f = stoneFace(pal, theme, stoneSeed); // a secret plate looks exactly like stone
        if (t === T.LEVER) {
          f.rect(6, 3, 4, 10, shade(pal.stone[0], -0.5));
          f.rect(5, 12, 6, 2, col);
        } else if (t === T.SWITCH) {
          f.rect(4, 4, 8, 8, shade(col, -0.45));
          f.rect(5, 5, 6, 6, shade(col, -0.2));
        } else if (t === T.PLATE) {
          top.rect(4, 4, 8, 8, shade(col, -0.25));
          top.rect(5, 5, 6, 6, col);
        } else if (t === T.TRIPWIRE) {
          for (let k = 0; k < 16; k++) top.set(k, 8, hex('#e03020'));
          top.rect(0, 7, 2, 3, hex('#c0c0c0'));
          top.rect(14, 7, 2, 3, hex('#c0c0c0'));
        }
      }
      faces.push(f);
      tops.push(top);
    }
    face[t] = faces.map((f) => f.canvas());
    const lp = lipTex(pal, theme, t === T.PHASE_ON ? T.BRICK : T.STONE, t * 13 + 5);
    lip[t] = lp.canvas();
    cube[t] = faces.map((f, ch) => isoCube(tops[ch], overhangFace(f, lp), { outline, edge: pal.top[2] }));
    cubeBare[t] = faces.map((f, ch) => isoCube(tops[ch], f, { outline }));
  }

  const fanPix = fanFrames();
  const jetPix = jetFrames(pal);
  const lavaPix = lavaFrames();
  const lavaTop = (f: number) => {
    const p = new Pix(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, lavaPix[f].get((x + y) % 16, (y * 3 + x) % 16));
    return p;
  };
  const [exitClosed, exitOpen] = exitSprites(pal);

  const art: Art = {
    theme,
    pal,
    face,
    lip,
    cube,
    cubeBare,
    ladder: ladderSprite(pal),
    rope: ropeSprite(pal, false),
    chain: ropeSprite(pal, true),
    fan: fanPix.map((p) => p.canvas()),
    fanCube: fanPix.map((p) => isoCube(p, p, { outline })),
    jet: jetPix.map((p) => p.canvas()),
    jetCube: jetPix.map((p) => isoCube(p, jetPix[0], { outline })),
    lava: lavaPix.map((p) => p.canvas()),
    lavaCube: lavaPix.map((p, f) => isoCube(lavaTop(f), p, {})),
    exitClosed,
    exitOpen,
    gold: goldFrames(),
    flame: flameFrames(),
    rock: rockSprites(pal, theme),
    runner: buildChars(RUNNER),
    wardens: WARDEN_ROBES.map(([r, eye]) =>
      buildChars({ skin: hex('#f0b890'), hair: hex('#000000'), shirt: hex(r), pants: hex(r), boots: hex('#2a1a10'), robe: hex(r), eyes: hex(eye) }),
    ),
  };
  return art;
}
