// Classic side-on renderer: chunky blocks with a visible top lip, inside a carved stone frame.

import { hash3, makeCanvas, drawText } from '@games/engine';
import { T, fanDir, channelOf } from '../core/level';
import { drawGhost, alcoveSprite, drawTriggerState, drawItem, drawBomb, drawTraps, runnerLook, boulderSprite } from './devices';
import { isSolid, support, S } from '../core/rules';
import { HOLE_TIME, HOLE_DIG, HOLE_REFILL, BURN_TIME, type Sim } from '../core/sim';
import { getArt, CELL, type Art } from './art';
import { actorFrame } from './actors';
import type { Fx } from './fx';
import { Pix, shade, mix } from './pix';

export interface ViewOpts {
  /** Hide actors (editor draws its own markers). */
  noActors?: boolean;
  /** Dim everything except this layer (iso editor). */
  layer?: number;
  /** Mark the bricks the runner could dig right now. */
  digGuides?: boolean;
  /** Show hidden ladders faintly (editor). */
  showHidden?: boolean;
  /** Extra sprites placed by cell (iso only): the adventure's doors and gates. */
  props?: Prop[];
}

/** A sprite in the iso scene: over a cube (`cube`, 32 x 32, where the block is) or standing in the cell. */
export interface Prop {
  x: number;
  y: number;
  z: number;
  img: HTMLCanvasElement;
  cube?: boolean;
  /** Nudge, in pixels. */
  dy?: number;
}

const FRAME = 8;
const DEVICE_SOLIDS = new Set<number>([T.PHASE_ON, T.LEVER, T.SWITCH, T.PLATE, T.TRIPWIRE, T.SECRET]);
const DRAWN_SOLIDS = new Set<number>([T.BRICK, T.STONE, T.WOOD, T.CRUMBLE, T.TRAP, ...DEVICE_SOLIDS]);
const frameCache = new Map<string, HTMLCanvasElement>();

export class SideView {
  ox = 0;
  oy = 0;
  camX = 0;
  camY = 0;
  framed = false;

  constructor(
    public vw: number,
    public vh: number,
  ) {}

  layout(sim: Sim, focus?: { x: number; y: number }) {
    const pw = sim.w * CELL, ph = sim.h * CELL;
    this.framed = pw + FRAME * 2 <= this.vw && ph + FRAME * 2 <= this.vh;
    const tx = pw <= this.vw ? Math.floor((this.vw - pw) / 2) : clamp(this.vw / 2 - (focus?.x ?? 0) * CELL, this.vw - pw, 0);
    const ty = ph <= this.vh ? Math.floor((this.vh - ph) / 2) : clamp(this.vh / 2 - (focus?.y ?? 0) * CELL, this.vh - ph, 0);
    this.ox = Math.round(tx);
    this.oy = Math.round(ty);
  }

  /** Put the map's top-left corner at a given screen spot (a camera worked it out). */
  place(sim: Sim, ox: number, oy: number) {
    this.framed = sim.w * CELL + FRAME * 2 <= this.vw && sim.h * CELL + FRAME * 2 <= this.vh;
    this.ox = Math.round(ox);
    this.oy = Math.round(oy);
  }

  /** Whether the whole map fits in the view at full size. */
  fits(sim: Sim): boolean {
    return sim.w * CELL <= this.vw && sim.h * CELL <= this.vh;
  }

  /** The cells on screen (with a margin for lips, exits and flames that poke out of their cell). */
  visibleCells(sim: Sim): { x0: number; y0: number; x1: number; y1: number } {
    return {
      x0: Math.max(0, Math.floor(-this.ox / CELL) - 1),
      y0: Math.max(0, Math.floor(-this.oy / CELL) - 1),
      x1: Math.min(sim.w, Math.ceil((this.vw - this.ox) / CELL) + 1),
      y1: Math.min(sim.h, Math.ceil((this.vh - this.oy) / CELL) + 2),
    };
  }

  project = (x: number, y: number, _z: number): [number, number] => [this.ox + x * CELL, this.oy + y * CELL];

  /** Cell under a screen point. */
  pick(sx: number, sy: number): { x: number; y: number; z: number } {
    return { x: Math.floor((sx - this.ox) / CELL), y: Math.floor((sy - this.oy) / CELL), z: 0 };
  }

  draw(ctx: CanvasRenderingContext2D, sim: Sim, fx: Fx | null, time: number, opts: ViewOpts = {}) {
    const art = getArt(sim.lv.theme);
    const { ox, oy } = this;
    const lv = sim.lv;
    const W = sim.w, H = sim.h;
    // only the cells on screen: a big level is mostly off it
    const { x0, y0, x1, y1 } = this.visibleCells(sim);

    if (this.framed) ctx.drawImage(stoneFrame(art, W * CELL, H * CELL), ox - FRAME, oy - FRAME);
    // dim the playfield slightly so the level reads against the sky
    ctx.fillStyle = 'rgba(0,0,20,0.28)';
    ctx.fillRect(ox, oy, W * CELL, H * CELL);

    const solidAt = (x: number, y: number) => isSolid(lv.get(x, y, 0)) || lv.get(x, y, 0) === T.TRAP;

    // pass 1: block faces, holes, liquids, machines
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const t = lv.get(x, y, 0);
        const px = ox + x * CELL, py = oy + y * CELL;
        const i = lv.idx(x, y, 0);
        const v = DEVICE_SOLIDS.has(t) ? channelOf(lv.meta[i]) : Math.floor(hash3(x, y, 0) * 4);
        if (DRAWN_SOLIDS.has(t)) {
          const shakeX = sim.crumble[i] > 0 ? (Math.sin(time * 70) > 0 ? 1 : -1) : 0;
          ctx.drawImage(art.face[t][v], px + shakeX, py);
          if (sim.burn[i] > 0) {
            ctx.fillStyle = `rgba(20,8,0,${(1 - sim.burn[i] / BURN_TIME) * 0.8})`;
            ctx.fillRect(px, py, CELL, CELL);
          }
        } else if (t === T.HOLE) {
          const rem = sim.holes[i];
          const elapsed = HOLE_TIME - rem;
          let frac = 0;
          if (elapsed < HOLE_DIG) frac = 1 - elapsed / HOLE_DIG;
          else if (rem < HOLE_REFILL) frac = 1 - rem / HOLE_REFILL;
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(px, py, CELL, CELL);
          if (frac > 0) {
            const sy = Math.round(CELL * (1 - frac));
            ctx.drawImage(art.face[T.BRICK][v], 0, sy, CELL, CELL - sy, px, py + sy, CELL, CELL - sy);
          }
        } else if (t === T.LAVA) {
          ctx.drawImage(art.lava[Math.floor(time * 6 + x) % 4], px, py);
          if (lv.get(x, y - 1, 0) !== T.LAVA) {
            ctx.fillStyle = 'rgba(255,140,30,0.22)';
            ctx.fillRect(px, py - 4, CELL, 4);
            ctx.fillStyle = '#ffe080';
            ctx.fillRect(px + ((Math.floor(time * 9) + x * 5) % 16), py, 2, 1);
          }
        } else if (t === T.FAN) {
          ctx.drawImage(art.fan[Math.floor(time * 24) % 4], px, py);
          drawArrow(ctx, px, py, fanDir(lv.meta[i]));
        } else if (t === T.JET) {
          ctx.drawImage(art.jet[sim.jetState(i) ? 1 : 0], px, py);
        }
        // contact shadow under overhangs
        if (!solidAt(x, y) && y > 0 && solidAt(x, y - 1)) {
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.fillRect(px, py, CELL, 2);
          ctx.fillStyle = 'rgba(0,0,0,0.15)';
          ctx.fillRect(px, py + 2, CELL, 2);
        }
      }

    // pass 2: top lips on exposed blocks
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const t = lv.get(x, y, 0);
        if (!DRAWN_SOLIDS.has(t)) continue;
        if (y > 0 && solidAt(x, y - 1)) continue;
        const i = lv.idx(x, y, 0);
        const shakeX = sim.crumble[i] > 0 ? (Math.sin(time * 70) > 0 ? 1 : -1) : 0;
        ctx.drawImage(art.lip[t], ox + x * CELL + shakeX, oy + y * CELL - 4);
      }

    // pass 3: ladders, ropes, exits, gold
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const t = lv.get(x, y, 0);
        const px = ox + x * CELL, py = oy + y * CELL;
        const i = lv.idx(x, y, 0);
        if (t === T.LADDER) ctx.drawImage(art.ladder, px, py);
        else if (t === T.HIDDEN_LADDER && opts.showHidden) {
          ctx.globalAlpha = 0.35;
          ctx.drawImage(art.ladder, px, py);
          ctx.globalAlpha = 1;
        }
        else if (t === T.BAR) ctx.drawImage(lv.meta[i] ? art.chain : art.rope, px, py);
        else if (t === T.PHASE_OFF) drawGhost(ctx, [[px, py], [px + 15, py], [px + 15, py + 15], [px, py + 15]], lv.meta[i], time);
        else if (t === T.HIDE) ctx.drawImage(alcoveSprite(), px, py);
        else if (t === T.LEVER || t === T.SWITCH) drawTriggerState(ctx, sim, i, px + 8, py + 8);
        else if (t === T.PLATE || t === T.TRIPWIRE || t === T.SECRET) drawTriggerState(ctx, sim, i, px + 8, py - 2);
        if (lv.items[i]) drawItem(ctx, lv.items[i], px + 8, py + 16, time);
        else if (t === T.EXIT) {
          if (sim.exitOpen) ctx.drawImage(art.exitOpen[Math.floor(time * 10) % art.exitOpen.length], px, py - 8);
          else ctx.drawImage(art.exitClosed, px, py - 8);
        }
        if (lv.gold[i]) {
          const bob = Math.round(Math.sin(time * 3 + x) * 1);
          ctx.drawImage(art.gold[Math.floor(time * 8 + x * 3) % art.gold.length], px + 2, py + 4 + bob);
        }
      }

    for (const b of sim.bombs) drawBomb(ctx, sim, b, ox + b.x * CELL + 8, oy + b.y * CELL + 16, time);
    drawTraps(ctx, sim, (x, y) => [ox + x * CELL + 8, oy + y * CELL + 16], time, art.gold[0]);
    if (opts.digGuides) drawDigGuides(ctx, sim, time, (x, y) => [ox + x * CELL, oy + y * CELL], 'side');
    // warden tracks: dotted lines on the floor, like the iso classics
    for (const t of sim.tracks) {
      ctx.fillStyle = t.kind === 'patrol' ? 'rgba(80,140,255,0.55)' : 'rgba(180,90,240,0.55)';
      for (const i of t.cells) {
        const x = i % W, y = Math.floor(i / W) % H;
        for (let k = 2; k < CELL; k += 4) ctx.fillRect(ox + x * CELL + k, oy + y * CELL + 14, 2, 1);
      }
    }

    // actors
    if (!opts.noActors) {
      for (const a of [...sim.wardens, sim.player]) {
        if (!a.alive) {
          if (a.kind === 'player' && a.deadTime < 0.25) drawActor(ctx, art, sim, a, this.project);
          continue;
        }
        drawActor(ctx, art, sim, a, this.project);
      }
    }

    // pass 4: water overlay and flames on top
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const t = lv.get(x, y, 0);
        const px = ox + x * CELL, py = oy + y * CELL;
        const i = lv.idx(x, y, 0);
        if (t === T.WATER) {
          ctx.fillStyle = 'rgba(40,140,230,0.55)';
          ctx.fillRect(px, py, CELL, CELL);
          if (lv.get(x, y - 1, 0) !== T.WATER) {
            ctx.fillStyle = 'rgba(168,236,255,0.9)';
            for (let k = 0; k < CELL; k++) {
              const wy = Math.round(Math.sin((x * CELL + k) * 0.5 + time * 4) * 0.8);
              ctx.fillRect(px + k, py + 1 + wy, 1, 1);
            }
            ctx.fillStyle = 'rgba(255,255,255,0.5)';
            ctx.fillRect(px + ((Math.floor(time * 5) + x * 7) % 14), py + 3, 2, 1);
          }
        }
        if (sim.burn[i] > 0) {
          const f = art.flame[Math.floor(time * 12 + x) % 4];
          ctx.drawImage(f, px, py - 4);
          if (t === T.WOOD && y > 0 && !solidAt(x, y - 1)) ctx.drawImage(art.flame[Math.floor(time * 12 + x + 2) % 4], px, py - 18);
        }
        if (sim.jetFlame[i]) ctx.drawImage(art.flame[Math.floor(time * 16 + y) % 4], px, py - 4);
      }

    if (fx) fx.draw(ctx, this.project);
  }
}

function drawActor(ctx: CanvasRenderingContext2D, art: Art, sim: Sim, a: Sim['player'], project: SideView['project']) {
  const p = sim.pos(a);
  const [sx, sy] = project(p.x, p.y, p.z);
  const look = a.kind === 'player' ? runnerLook(sim) : { alpha: 1 };
  if (look.as === 'brick') {
    ctx.drawImage(art.face[T.BRICK][0], Math.round(sx), Math.round(sy));
    return;
  }
  if (look.as === 'ball') {
    // rolls with you: a cell's travel turns it most of the way round
    ctx.drawImage(boulderSprite((p.x + p.y * 0.5) * 2.4), Math.round(sx) + 1, Math.round(sy) + 1);
  } else {
    const f = actorFrame(art, sim, look.as === 'warden' ? { ...a, kind: 'warden', color: 0 } : a);
    ctx.globalAlpha = look.alpha;
    ctx.drawImage(f.img, Math.round(sx) - 1, Math.round(sy) - 1 + f.dy);
    ctx.globalAlpha = 1;
  }
  if (a.frozen > 0) {
    ctx.fillStyle = 'rgba(140,220,255,0.45)';
    ctx.fillRect(Math.round(sx) + 2, Math.round(sy), 12, 16);
  }
  if (a.carrying) ctx.drawImage(art.gold[0], Math.round(sx) + 2, Math.round(sy) - 9, 8, 8);
  wardenMarks(ctx, a, Math.round(sx) + 8, Math.round(sy), 'side');
}

/** Force field over a trapped warden, and a "!" over a wild warden that has spotted you. */
export function wardenMarks(ctx: CanvasRenderingContext2D, a: Sim['player'], cx: number, top: number, mode: 'side' | 'iso') {
  if (a.kind !== 'warden' || !a.alive) return;
  if (a.trapped > 0) {
    const flick = 0.35 + 0.15 * Math.sin(a.anim * 12);
    ctx.fillStyle = `rgba(120,240,255,${flick})`;
    // a flat dome you can stand on, across the top of the hole
    const w = mode === 'side' ? 16 : 20;
    for (let k = 0; k < 3; k++) ctx.fillRect(cx - w / 2 + k * 2, top - 1 - k + (mode === 'iso' ? 0 : 0), w - k * 4, 1);
  }
  if (a.wardenKind === 'wanderer' && a.chasing && a.trapped <= 0) drawText(ctx, '!', cx, top - 10, { align: 'center', color: '#ff6060' });
}

function drawArrow(ctx: CanvasRenderingContext2D, px: number, py: number, dir: number) {
  ctx.fillStyle = '#ffe060';
  const pts: Record<number, [number, number][]> = {
    0: [[1, 7], [1, 8], [2, 6], [2, 9]],
    1: [[14, 7], [14, 8], [13, 6], [13, 9]],
    2: [[7, 1], [8, 1], [6, 2], [9, 2]],
    3: [[7, 1], [8, 1], [6, 2], [9, 2]],
    4: [[7, 14], [8, 14], [6, 13], [9, 13]],
  };
  for (const [x, y] of pts[dir] ?? []) ctx.fillRect(px + x, py + y, 1, 1);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** Carved stone frame around the playfield, like the 90s classics. */
function stoneFrame(art: Art, w: number, h: number): HTMLCanvasElement {
  const key = `${art.theme}:${w}x${h}`;
  let c = frameCache.get(key);
  if (c) return c;
  const W = w + FRAME * 2, H = h + FRAME * 2;
  const p = new Pix(W, H);
  const base = mix(art.pal.stone[0], [70, 64, 58, 255], 0.6);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x >= FRAME && y >= FRAME && x < W - FRAME && y < H - FRAME;
      if (inside) continue;
      const n = hash3(x >> 1, y >> 1, 77);
      let col = shade(base, (n - 0.5) * 0.5);
      const edgeOut = Math.min(x, y, W - 1 - x, H - 1 - y);
      const edgeIn = Math.min(Math.abs(x - (FRAME - 1)), Math.abs(y - (FRAME - 1)), Math.abs(x - (W - FRAME)), Math.abs(y - (H - FRAME)));
      if (edgeOut === 0) col = shade(base, -0.6);
      else if (edgeOut === 1) col = shade(base, 0.35);
      if (edgeIn === 0) col = shade(base, -0.7);
      p.set(x, y, col);
    }
  // rivets along the frame
  for (let x = 16; x < W - 8; x += 32)
    for (const y of [3, H - 5]) {
      p.set(x, y, shade(base, 0.6)); p.set(x + 1, y + 1, shade(base, -0.6)); p.set(x + 1, y, shade(base, 0.2));
    }
  for (let y = 16; y < H - 8; y += 32)
    for (const x of [3, W - 5]) {
      p.set(x, y, shade(base, 0.6)); p.set(x + 1, y + 1, shade(base, -0.6)); p.set(x + 1, y, shade(base, 0.2));
    }
  c = makeCanvas(W, H);
  c.getContext('2d')!.drawImage(p.canvas(), 0, 0);
  frameCache.set(key, c);
  return c;
}

/** The cell the runner would dig from right now (digging snaps to the nearer cell mid-step). */
export function digOrigin(sim: Sim): { x: number; y: number; z: number } | null {
  const p = sim.player;
  if (!p.alive || (p.moving && p.fy !== p.y)) return null;
  const near = p.moving && p.t < 0.5 ? { x: p.fx, y: p.fy, z: p.fz } : { x: p.x, y: p.y, z: p.z };
  const st = support(sim, near.x, near.y, near.z);
  return st === S.STAND || st === S.LADDER ? near : null;
}

/** Pulsing brackets on each brick a dig would hit right now. */
function drawDigGuides(ctx: CanvasRenderingContext2D, sim: Sim, time: number, at: (x: number, y: number) => [number, number], _mode: 'side') {
  const o = digOrigin(sim);
  if (!o) return;
  const a = 0.45 + 0.3 * Math.sin(time * 7);
  ctx.fillStyle = `rgba(96,240,255,${a})`;
  for (const dx of [-1, 1]) {
    if (!sim.canDigFrom(o.x, o.y, o.z, dx, 0)) continue;
    const [px, py] = at(o.x + dx, o.y + 1);
    // corner brackets
    for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [15, 0, -1, 1], [0, 15, 1, -1], [15, 15, -1, -1]] as const) {
      ctx.fillRect(px + cx, py + cy, 4 * sx || 1, 1);
      ctx.fillRect(px + cx, py + cy, 1, 4 * sy || 1);
    }
  }
}
