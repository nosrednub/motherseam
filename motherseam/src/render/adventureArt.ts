// Pixel sprites for the iso adventure, in the style of the iso cubes: vault doors (shut, open,
// cleared), key gates, relic gates (cracked wall, deep water, a dead updraft vent), keys and the four
// relic icons. Built once, procedurally, like the rest of the art.

import { hex, mix, shade, Pix, type RGBA } from './pix';
import type { Relic } from '../adventure/overworld';

export interface AdventureArt {
  door: { shut: HTMLCanvasElement; open: HTMLCanvasElement[]; cleared: HTMLCanvasElement };
  /** Cube overlays (32 x 32, drawn where the cube is). */
  keyGate: HTMLCanvasElement;
  crack: HTMLCanvasElement;
  deep: HTMLCanvasElement;
  vent: HTMLCanvasElement;
  key: HTMLCanvasElement;
  /** A side vault's bonus treasure. */
  treasure: HTMLCanvasElement;
  relic: Record<Relic, HTMLCanvasElement>;
  /** A small glowing marker over a story trigger or a link to another realm. */
  story: HTMLCanvasElement;
  link: HTMLCanvasElement;
}

let cached: AdventureArt | null = null;

export function adventureArt(): AdventureArt {
  return (cached ??= build());
}

const OUT = hex('#120c14');
const GOLD: [RGBA, RGBA, RGBA] = [hex('#8a5a10'), hex('#e8b030'), hex('#fff0a0')];
const IRON: [RGBA, RGBA, RGBA] = [hex('#24242c'), hex('#4c4c5c'), hex('#8a8aa0')];

/** Which face of a 32 x 32 iso cube a pixel is on: top, left or right (or none). */
function face(px: number, py: number): 'top' | 'left' | 'right' | null {
  const cx = px + 0.5, cy = py + 0.5;
  const ta = (cx - 16) / 16, tb = cy / 8;
  const wx = (ta + tb) / 2, wz = (tb - ta) / 2;
  if (wx >= 0 && wx < 1 && wz >= 0 && wz < 1) return 'top';
  if (px < 16) {
    const v = cy - (8 + cx * 0.5);
    if (v >= 0 && v < 16) return 'left';
  } else {
    const v = cy - (16 - (cx - 16) * 0.5);
    if (v >= 0 && v < 16) return 'right';
  }
  return null;
}

function build(): AdventureArt {
  return {
    door: doors(),
    keyGate: keyGate(),
    crack: crack(),
    deep: deep(),
    vent: vent(),
    key: keyIcon(),
    treasure: treasureIcon(),
    relic: { pickaxe: pickaxe(), 'diving helm': helm(), 'heat ward': ward(), 'wind cloak': cloak() },
    story: story(),
    link: link(),
  };
}

/** A vault door: a carved stone arch round a bronze door. */
function doors(): AdventureArt['door'] {
  const stone: [RGBA, RGBA, RGBA] = [hex('#4a4440'), hex('#7a7268'), hex('#b0a898')];
  const arch = (p: Pix) => {
    for (let y = 4; y < 28; y++) {
      p.set(1, y, stone[2]); p.set(2, y, stone[1]); p.set(3, y, stone[0]);
      p.set(14, y, stone[2]); p.set(15, y, stone[1]); p.set(16, y, stone[0]);
    }
    for (let x = 1; x < 17; x++) {
      const top = Math.round(4 - Math.sqrt(Math.max(0, 49 - (x - 8.5) ** 2)) * 0.6);
      for (let y = top; y < top + 3; y++) p.set(x, y, stone[Math.min(2, y - top)]);
    }
    p.rect(7, 0, 4, 2, hex('#60e0a0'));
  };
  const inner = (p: Pix, c: (x: number, y: number) => RGBA) => {
    for (let y = 5; y < 28; y++)
      for (let x = 4; x < 14; x++) {
        const r = Math.sqrt((x - 8.5) ** 2) * 0.6;
        if (y < 7 - r * 0.5) continue;
        p.set(x, y, c(x, y));
      }
  };
  const shutP = new Pix(18, 28);
  arch(shutP);
  inner(shutP, (x, y) => (x === 8 || x === 9 ? hex('#5a3a18') : (y % 6 === 0 ? hex('#6a4420') : x < 9 ? hex('#a06a2c') : hex('#8a5a24'))));
  // the ring handle and studs
  shutP.set(11, 17, GOLD[2]); shutP.set(11, 18, GOLD[1]); shutP.set(12, 17, GOLD[0]);
  for (const [x, y] of [[5, 10], [12, 10], [5, 22], [12, 22]]) shutP.set(x, y, GOLD[1]);
  const open: HTMLCanvasElement[] = [];
  for (let f = 0; f < 4; f++) {
    const p = new Pix(18, 28);
    arch(p);
    inner(p, (x, y) => mix(hex('#100818'), hex('#60e0a0'), Math.max(0, 0.6 - Math.abs(y - 18 - Math.sin(f * 1.6 + x) * 3) / 12)));
    open.push(p.canvas());
  }
  const clearedP = new Pix(18, 28);
  arch(clearedP);
  inner(clearedP, (x, y) => (x === 8 || x === 9 ? hex('#3a3a18') : y % 6 === 0 ? hex('#444420') : x < 9 ? hex('#7a7a34') : hex('#62622a')));
  // a gold star over the arch: cleared
  const star = [[8, 0], [9, 0], [7, 1], [8, 1], [9, 1], [10, 1], [6, 2], [7, 2], [8, 2], [9, 2], [10, 2], [11, 2], [7, 3], [10, 3]];
  clearedP.rect(6, 0, 6, 4, [0, 0, 0, 0]);
  for (const [x, y] of star) clearedP.set(x, y, GOLD[2]);
  // a green tick on the door
  for (const [x, y] of [[6, 16], [7, 17], [8, 18], [9, 17], [10, 16], [11, 15]]) {
    clearedP.set(x, y, hex('#80ff90'));
    clearedP.set(x, y + 1, hex('#208030'));
  }
  return { shut: shutP.canvas(), open, cleared: clearedP.canvas() };
}

/** Iron bars across both side faces of the cube, and a gold lock. */
function keyGate(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const f = face(x, y);
      if (!f) continue;
      if (f === 'top') {
        p.set(x, y, (x + y) % 4 === 0 ? IRON[0] : hex('#30303a', 230));
        continue;
      }
      const bar = f === 'left' ? x % 4 === 1 : x % 4 === 2;
      const v = f === 'left' ? y - (8 + (x + 0.5) * 0.5) : y - (16 - (x - 15.5) * 0.5);
      const rail = Math.abs(v - 2) < 1 || Math.abs(v - 13) < 1;
      if (bar || rail) p.set(x, y, f === 'left' ? IRON[2] : IRON[1]);
      else p.set(x, y, hex('#0c0a10', 200));
    }
  // the lock, on the left face
  p.rect(6, 16, 5, 6, GOLD[1]);
  p.rect(6, 16, 5, 1, GOLD[2]);
  p.set(8, 18, OUT); p.set(8, 19, OUT);
  return p.canvas();
}

/** Dark cracks across a stone cube: a Pickaxe breaks it. */
function crack(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  const dark = hex('#100c0c', 230), lite = hex('#d0c8b8', 160);
  const lines: [number, number, number, number][] = [
    [16, 3, 12, 8], [12, 8, 15, 12], [15, 12, 11, 17], [11, 17, 13, 24], [13, 24, 9, 29],
    [12, 8, 7, 9], [20, 6, 22, 11], [22, 11, 19, 16], [19, 16, 23, 22], [23, 22, 21, 28],
  ];
  for (const [x0, y0, x1, y1] of lines) {
    p.line(x0, y0, x1, y1, dark);
    p.line(x0 + 1, y0, x1 + 1, y1, lite);
  }
  return p.canvas();
}

/** A cube of deep, dark water: a Diving helm gets you through. */
function deep(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const f = face(x, y);
      if (!f) continue;
      const base = f === 'top' ? hex('#2a70c8') : f === 'left' ? hex('#14408a') : hex('#0e3070');
      const ripple = f === 'top' && (x * 3 + y * 5) % 13 === 0;
      p.set(x, y, ripple ? hex('#a8e0ff') : base);
    }
  for (const [x, y] of [[9, 20], [10, 15], [22, 22], [21, 18], [23, 13]]) {
    p.set(x, y, hex('#c0f0ff'));
    p.set(x + 1, y - 1, hex('#80c8f0'));
  }
  return p.canvas();
}

/** A dead vent in the walkway's top: a Wind cloak wakes the updraft. */
function vent(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 32; x++) {
      if (face(x, y) !== 'top') continue;
      const cx = x + 0.5 - 16, cy = (y + 0.5 - 8) * 2;
      const r = Math.hypot(cx, cy);
      if (r < 9) p.set(x, y, Math.round(r) % 3 === 0 ? hex('#a0a8b8') : hex('#202430'));
    }
  return p.canvas();
}

function keyIcon(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const r = Math.hypot(x - 3.5, y - 3.5);
      if (r < 3.4 && r > 1.4) p.set(x, y, GOLD[r < 2.4 ? 2 : 1]);
    }
  p.line(5, 5, 10, 10, GOLD[1], 2);
  p.set(8, 10, GOLD[0]); p.set(9, 11, GOLD[0]); p.set(10, 8, GOLD[0]);
  p.outline(OUT);
  return p.canvas();
}

/** A cut green gem in a gold setting. */
function treasureIcon(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const dx = Math.abs(x - 5.5), dy = y - 5.5;
      const inGem = dy < 0 ? dx < 5 - Math.max(0, -dy - 2.5) * 1.6 : dx < 5 - dy;
      if (y >= 1 && y <= 10 && inGem) p.set(x, y, y < 4 ? hex('#a0ffc0') : x < 6 ? hex('#30c070') : hex('#108040'));
    }
  for (let x = 1; x < 11; x++) p.set(x, 4, GOLD[1]);
  p.set(4, 2, hex('#ffffff'));
  p.outline(OUT);
  return p.canvas();
}

function pickaxe(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  p.line(2, 10, 8, 4, hex('#8a5a2a'), 1);
  p.line(3, 10, 9, 4, hex('#c08040'), 1);
  for (let x = 2; x < 11; x++) {
    const y = Math.round(3 + ((x - 6) / 4) ** 2 * 2) - 1;
    p.set(x, y, IRON[2]);
    p.set(x, y + 1, IRON[1]);
  }
  p.outline(OUT);
  return p.canvas();
}

function helm(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const r = Math.hypot(x - 5.5, y - 5.5);
      if (r < 5) p.set(x, y, r < 2.6 ? hex('#a8e0ff') : r < 3.4 ? IRON[0] : hex('#c89040'));
    }
  p.set(4, 4, hex('#ffffff'));
  p.outline(OUT);
  return p.canvas();
}

function ward(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const half = 5 - Math.max(0, y - 5) * 0.8;
      if (y >= 1 && Math.abs(x - 5.5) < half) p.set(x, y, hex('#c03a20'));
    }
  for (let y = 3; y < 9; y++)
    for (let x = 4; x < 8; x++) if (Math.abs(x - 5.5) < (9 - y) * 0.4) p.set(x, y, y < 6 ? hex('#ffe060') : hex('#ff9030'));
  p.outline(OUT);
  return p.canvas();
}

function cloak(): HTMLCanvasElement {
  const p = new Pix(12, 12);
  const c = hex('#d0f4ff'), d = hex('#60a8d0');
  for (let k = 0; k < 3; k++) {
    const y = 2 + k * 3;
    for (let x = 1 + k; x < 10; x++) p.set(x, y + Math.round(Math.sin(x * 0.9 + k) * 0.8), x < 7 ? c : d);
  }
  p.outline(shade(d, -0.6));
  return p.canvas();
}

function story(): HTMLCanvasElement {
  const p = new Pix(10, 14);
  p.rect(1, 1, 8, 10, hex('#f0e0b0'));
  for (let y = 3; y < 10; y += 2) p.rect(2, y, 6, 1, hex('#806040'));
  p.rect(1, 0, 8, 1, hex('#c0a060'));
  p.rect(1, 11, 8, 1, hex('#c0a060'));
  p.outline(OUT);
  return p.canvas();
}

function link(): HTMLCanvasElement {
  const p = new Pix(16, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 16; x++) {
      const r = Math.hypot((x - 7.5) / 7.5, (y - 5.5) / 5.5);
      if (r < 1 && r > 0.55) p.set(x, y, mix(hex('#80ffd0'), hex('#2060ff'), r));
    }
  return p.canvas();
}
