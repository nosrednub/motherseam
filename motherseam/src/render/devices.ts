// Sprites and overlays for the classic devices: bombs, pickups, phase blocks, triggers, alcoves.

import { drawText } from '@games/engine';
import { T, ITEM, POWER, BOMB_NAMES, isPower, channelOf } from '../core/level';
import type { Sim } from '../core/sim';
import { CHANNEL_COLORS } from './art';
import { Pix, hex, shade } from './pix';

/** Band color per bomb type (X, Y, Z, cross, star, burst). */
export const BOMB_COLORS = ['#ffffff', '#ff5040', '#50ff60', '#5090ff', '#ffa030', '#c060ff', '#f0f0f0'];

const bombCache = new Map<string, HTMLCanvasElement>();

/** 12x12 bomb: dark ball, colored band for its type, fuse; `lit` adds a spark. */
export function bombSprite(type: number, lit: boolean): HTMLCanvasElement {
  const key = `${type}:${lit}`;
  let c = bombCache.get(key);
  if (c) return c;
  const p = new Pix(12, 12);
  const band = hex(BOMB_COLORS[type] ?? '#ffffff');
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const dx = x - 5.5, dy = y - 7;
      const r = Math.hypot(dx, dy);
      if (r > 4.6) continue;
      let col = hex('#2a2a34');
      if (Math.abs(dy) < 1.2) col = band;
      if (dx < -1 && dy < -1 && r < 3.5) col = shade(col, 0.35);
      p.set(x, y, col);
    }
  p.set(6, 2, hex('#a08060'));
  p.set(7, 1, hex('#a08060'));
  if (lit) {
    p.set(8, 0, hex('#ffffff'));
    p.set(7, 0, hex('#ffd040'));
    p.set(8, 1, hex('#ff8020'));
  }
  p.outline(hex('#0a0a10'));
  c = p.canvas();
  bombCache.set(key, c);
  return c;
}

let kegCache: HTMLCanvasElement | null = null;
export function kegSprite(): HTMLCanvasElement {
  if (kegCache) return kegCache;
  const p = new Pix(10, 12);
  p.rect(1, 3, 8, 9, hex('#8a5428'));
  p.rect(2, 2, 6, 1, hex('#b07038'));
  p.rect(2, 3, 2, 9, hex('#b07038'));
  p.rect(1, 4, 8, 1, hex('#4a4a52'));
  p.rect(1, 9, 8, 1, hex('#4a4a52'));
  p.rect(5, 0, 1, 2, hex('#ffd040'));
  p.outline(hex('#200808'));
  kegCache = p.canvas();
  return kegCache;
}

let alcove: HTMLCanvasElement | null = null;
/** A dark arched alcove set into the wall. */
export function alcoveSprite(): HTMLCanvasElement {
  if (alcove) return alcove;
  const p = new Pix(16, 16);
  for (let y = 2; y < 16; y++)
    for (let x = 2; x < 14; x++) {
      const arch = y < 6 ? Math.hypot(x - 7.5, y - 6) < 5.6 : true;
      if (arch) p.set(x, y, hex(y > 12 ? '#141018' : '#06040a'));
    }
  for (let x = 3; x < 13; x++) p.set(x, 15, hex('#2a2430'));
  p.outline(hex('#5a5048'));
  alcove = p.canvas();
  return alcove;
}

/** Draw a pickup (bomb, five-pack, powder keg) with its base at (cx, bottom). */
export function drawItem(ctx: CanvasRenderingContext2D, code: number, cx: number, bottom: number, time: number) {
  const bob = Math.round(Math.sin(time * 3 + cx) * 1);
  if (isPower(code)) {
    ctx.fillStyle = 'rgba(255,240,140,0.35)';
    ctx.fillRect(Math.round(cx - 6), Math.round(bottom - 3), 12, 2);
    ctx.drawImage(powerSprite(code), Math.round(cx - 6), Math.round(bottom - 14 + bob));
    return;
  }
  if (code === ITEM.POWDER_KEG) {
    ctx.drawImage(kegSprite(), Math.round(cx - 5), Math.round(bottom - 13 + bob));
    return;
  }
  const pack = (code & ITEM.PACK) !== 0;
  // green glow for one bomb, red for a pack of five (as in the iso classics)
  ctx.fillStyle = pack ? 'rgba(255,60,40,0.45)' : 'rgba(60,255,90,0.4)';
  ctx.fillRect(Math.round(cx - 6), Math.round(bottom - 3), 12, 2);
  ctx.drawImage(bombSprite(code & 7, false), Math.round(cx - 6), Math.round(bottom - 13 + bob));
  if (pack) drawText(ctx, '5', cx + 5, bottom - 14 + bob, { color: '#ffd0c0', shadow: '#300' });
}

/** Draw a placed bomb; fuse sparks blink faster as it gets close (armed bombs blink when you're near). */
export function drawBomb(ctx: CanvasRenderingContext2D, sim: Sim, b: Sim['bombs'][number], cx: number, bottom: number, time: number) {
  const p = sim.player;
  const near = Math.abs(p.x - b.x) + Math.abs(p.y - b.y) + Math.abs(p.z - b.z) <= 3;
  const rate = b.armed ? (near ? 6 : 0) : b.fuse < 0.6 ? 16 : 6;
  const lit = rate > 0 && Math.floor(time * rate) % 2 === 0;
  ctx.drawImage(bombSprite(b.type, lit), Math.round(cx - 6), Math.round(bottom - 12));
  if (b.armed) drawText(ctx, BOMB_NAMES[b.type][0], cx, bottom - 20, { align: 'center', color: BOMB_COLORS[b.type] });
}

/** Ghost of a phase block that's currently gone: a dashed outline in its channel color. */
export function drawGhost(ctx: CanvasRenderingContext2D, pts: [number, number][], meta: number, time: number) {
  ctx.strokeStyle = CHANNEL_COLORS[channelOf(meta)];
  ctx.globalAlpha = 0.45 + 0.2 * Math.sin(time * 4);
  ctx.setLineDash([2, 2]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + 0.5, y + 0.5) : ctx.moveTo(x + 0.5, y + 0.5)));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** Lever handle (up, or swung down and ticking while active) and switch toggle, drawn over the block. */
export function drawTriggerState(ctx: CanvasRenderingContext2D, sim: Sim, i: number, cx: number, cy: number) {
  const t = sim.lv.tiles[i];
  const ch = channelOf(sim.lv.meta[i]);
  const col = CHANNEL_COLORS[ch];
  if (t === T.LEVER) {
    const active = sim.leverTime(i) > 0;
    ctx.fillStyle = '#d0d0d8';
    for (let k = 0; k < 5; k++) ctx.fillRect(Math.round(cx + (active ? k * 0.6 : k * 0.6)), Math.round(cy + (active ? k : -k)), 1, 1);
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(cx + 2), Math.round(cy + (active ? 4 : -5)), 3, 2);
  } else if (t === T.SWITCH) {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(cx - 1), Math.round(cy + (sim.channels[ch] ? 1 : -3)), 3, 3);
  } else if ((t === T.PLATE || t === T.SECRET || t === T.TRIPWIRE) && sim.isTriggerUsed(i)) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(Math.round(cx - 4), Math.round(cy - 1), 8, 2);
  }
}

// ---- power-ups ----

const powerCache = new Map<number, HTMLCanvasElement>();

/** 12x12 icon for each power-up, on a little pedestal glow so it reads as a pickup. */
export function powerSprite(code: number): HTMLCanvasElement {
  let c = powerCache.get(code);
  if (c) return c;
  const p = new Pix(12, 12);
  const disc = (cx: number, cy: number, r: number, col: string) => {
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (Math.hypot(x - cx, y - cy) <= r) p.set(x, y, hex(col));
  };
  switch (code) {
    case POWER.LIFE:
      p.rect(3, 2, 6, 5, hex('#f0b890'));
      p.rect(3, 2, 6, 1, hex('#7a3a14'));
      p.rect(2, 7, 8, 4, hex('#f2f2f6'));
      p.rect(8, 0, 3, 1, hex('#80ff90'));
      p.rect(9, 0, 1, 3, hex('#80ff90'));
      break;
    case POWER.GHOSTLIGHT:
      disc(6, 5, 4, '#c0e8ff');
      p.rect(2, 5, 9, 6, hex('#c0e8ff'));
      p.set(4, 4, hex('#203040'));
      p.set(7, 4, hex('#203040'));
      break;
    case POWER.BRICKSKIN:
      p.rect(1, 3, 10, 7, hex('#b2ab78'));
      p.rect(1, 6, 10, 1, hex('#5a5434'));
      p.rect(5, 3, 1, 3, hex('#5a5434'));
      p.rect(3, 0, 6, 2, hex('#ffe060'));
      break;
    case POWER.BOULDER:
      disc(5.5, 5.5, 5, '#8a8272');
      disc(4.5, 4.5, 3, '#b2aa96');
      for (const [x, y] of [[3, 3], [4, 4], [4, 5], [7, 6], [8, 7], [7, 8]]) p.set(x, y, hex('#544e42'));
      break;
    case POWER.TREAD_MINE:
      disc(6, 7, 4, '#5a5a62');
      p.rect(5, 1, 2, 3, hex('#9a9aa2'));
      p.set(6, 6, hex('#ff3030'));
      break;
    case POWER.PLUNGER:
      p.rect(2, 6, 8, 5, hex('#c03020'));
      p.rect(5, 1, 2, 5, hex('#c0c0c0'));
      p.rect(3, 1, 6, 1, hex('#c0c0c0'));
      break;
    case POWER.MASK:
      for (const x of [2, 5, 6, 9]) p.set(x, 1, hex('#b9b2a0'));
      p.rect(2, 2, 8, 8, hex('#b9b2a0'));
      p.rect(2, 4, 8, 1, hex('#6e6858'));
      p.rect(2, 9, 8, 1, hex('#6e6858'));
      p.rect(3, 5, 2, 1, hex('#ff4030'));
      p.rect(7, 5, 2, 1, hex('#ff4030'));
      break;
    case POWER.FOOLS_GOLD:
      p.rect(2, 4, 8, 6, hex('#ffd030'));
      p.rect(2, 4, 8, 1, hex('#fff8c0'));
      for (const [x, y] of [[6, 0], [6, 1], [6, 2], [5, 1], [7, 1]]) p.set(x, y, hex('#a0f0ff'));
      break;
  }
  p.outline(hex('#08080c'));
  c = p.canvas();
  powerCache.set(code, c);
  return c;
}

/** Tread mines on the floor (blinking once armed) and fool's gold, which look like gold. */
export function drawTraps(
  ctx: CanvasRenderingContext2D,
  traps: Pick<Sim, 'mines' | 'decoys'>,
  at: (x: number, y: number, z: number) => [number, number],
  time: number,
  gold: HTMLCanvasElement,
) {
  for (const m of traps.mines) {
    const [cx, by] = at(m.x, m.y, m.z);
    ctx.fillStyle = '#4a4a52';
    ctx.fillRect(Math.round(cx - 4), Math.round(by - 3), 8, 3);
    ctx.fillStyle = m.armed && Math.floor(time * 4) % 2 ? '#ff3030' : '#802020';
    ctx.fillRect(Math.round(cx - 1), Math.round(by - 4), 2, 1);
  }
  for (const d of traps.decoys) {
    const [cx, by] = at(d.x, d.y, d.z);
    ctx.drawImage(gold, Math.round(cx - 6), Math.round(by - 12));
  }
}

/** How the runner looks under a power-up: see-through, a brick, a glowing ball, or a warden. */
export function runnerLook(sim: Sim): { alpha: number; as?: 'brick' | 'warden' | 'ball' } {
  if (!(sim.powerT > 0)) return { alpha: 1 };
  switch (sim.power) {
    case POWER.GHOSTLIGHT: return { alpha: 0.3 };
    case POWER.BRICKSKIN: return { alpha: 1, as: 'brick' };
    case POWER.MASK: return { alpha: 1, as: 'warden' };
    // the runner curls up into a boulder; it flickers back to the runner as it wears off
    case POWER.BOULDER: return sim.powerT < 1.5 && Math.floor(sim.time * 8) % 2 ? { alpha: 1 } : { alpha: 1, as: 'ball' };
  }
  return { alpha: 1 };
}

const BALL_FRAMES = 16;
const BALL_SIZE = 15;
let ballFrames: HTMLCanvasElement[] | null = null;

/** A rough stone boulder, turned `angle` radians as it rolls. */
export function boulderSprite(angle: number): HTMLCanvasElement {
  if (!ballFrames) {
    const stone = hex('#968e7c'), crack = hex('#544e42');
    const edge = hex('#2a1a30');
    const r = BALL_SIZE / 2;
    ballFrames = [];
    for (let f = 0; f < BALL_FRAMES; f++) {
      const turn = (f / BALL_FRAMES) * Math.PI * 2;
      const p = new Pix(BALL_SIZE, BALL_SIZE);
      for (let y = 0; y < BALL_SIZE; y++)
        for (let x = 0; x < BALL_SIZE; x++) {
          const dx = x + 0.5 - r, dy = y + 0.5 - r, d = Math.hypot(dx, dy);
          if (d > r) continue;
          if (d > r - 0.9) {
            p.set(x, y, edge);
            continue;
          }
          const a = (((Math.atan2(dy, dx) - turn) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          // three bent cracks and a few chips turn with it
          const bend = (a + d * 0.18) % ((Math.PI * 2) / 3);
          const base = d > 1.5 && bend * d < 1 ? crack : shade(stone, Math.sin(a * 5 + d * 2) * 0.12);
          // lit from the top left, a little shine near it
          const light = (-dx - dy) / (r * 2.8) - (d / r) * 0.12;
          p.set(x, y, shade(base, light));
        }
      ballFrames.push(p.canvas());
    }
  }
  const i = Math.round((angle / (Math.PI * 2)) * BALL_FRAMES);
  return ballFrames[((i % BALL_FRAMES) + BALL_FRAMES) % BALL_FRAMES];
}
