// Isometric renderer in the classic style: floating islands of chunky pixel cubes.

import { hash3 } from '@games/engine';
import { T, channelOf } from '../core/level';
import { drawGhost, alcoveSprite, drawTriggerState, drawItem, drawBomb, drawTraps, runnerLook, boulderSprite } from './devices';
import { HOLE_TIME, HOLE_DIG, HOLE_REFILL, BURN_TIME, type Sim, type Actor } from '../core/sim';
import { getArt, type Art } from './art';
import { actorFrame } from './actors';
import type { Fx } from './fx';
import { digOrigin, wardenMarks, type ViewOpts } from './sideView';
import { S, isSolid, support, onCorner, legalMove } from '../core/rules';
import { Pix, css } from './pix';

const TW = 16; // half tile width
const TH = 8; // half tile height
const BH = 16; // block height

interface Item {
  key: number;
  draw: () => void;
}

let waterCube: HTMLCanvasElement | null = null;
let waterCubeTop: HTMLCanvasElement | null = null;

function buildWater(surface: boolean): HTMLCanvasElement {
  const p = new Pix(32, 32);
  for (let py = 0; py < 32; py++)
    for (let px = 0; px < 32; px++) {
      const cx = px + 0.5, cy = py + 0.5;
      const ta = (cx - 16) / 16, tb = cy / 8;
      const wx = (ta + tb) / 2, wz = (tb - ta) / 2;
      if (wx >= 0 && wx < 1 && wz >= 0 && wz < 1) {
        if (surface) p.set(px, py, (px + py * 3) % 11 === 0 ? [200, 245, 255, 220] : [70, 170, 235, 170]);
        continue;
      }
      if (px < 16 ? cy - (8 + cx * 0.5) >= 0 && cy - (8 + cx * 0.5) < 16 : cy - (16 - (cx - 16) * 0.5) >= 0 && cy - (16 - (cx - 16) * 0.5) < 16)
        p.set(px, py, px < 16 ? [40, 130, 215, 150] : [30, 105, 190, 150]);
    }
  return p.canvas();
}

/** Turn a world direction into its on-screen direction for a view rotated `rot` quarter turns. */
export function rotateDir(dx: number, dz: number, rot: number): [number, number] {
  switch (rot & 3) {
    case 1: return [-dz, dx];
    case 2: return [-dx, -dz];
    case 3: return [dz, -dx];
    default: return [dx, dz];
  }
}

/** The world direction that shows up on screen as (vx, vz). */
export function unrotateDir(vx: number, vz: number, rot: number): [number, number] {
  return rotateDir(vx, vz, (4 - (rot & 3)) & 3);
}

/** cos/sin of a camera angle in quarter turns; exact at the four resting angles so sprites stay pixel-aligned. */
function turnCS(angle: number): [number, number] {
  if (Number.isInteger(angle)) return ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[((angle % 4) + 4) % 4] as [number, number];
  const a = (angle * Math.PI) / 2;
  return [Math.cos(a), Math.sin(a)];
}

/** How long one quarter turn of the camera takes, in seconds. */
const TURN_TIME = 0.45;

const faceCache = new WeakMap<CanvasImageSource, [string, string, string]>();

/** Top, left and right face colours of a cube sprite (used to draw it while the camera turns). */
function faceColors(img: HTMLCanvasElement): [string, string, string] {
  let c = faceCache.get(img);
  if (!c) {
    const data = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
    const avg = (x0: number, y0: number) => {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0 - 2; y <= y0 + 2; y++)
        for (let x = x0 - 2; x <= x0 + 2; x++) {
          const i = (y * img.width + x) * 4;
          if (data[i + 3] < 40) continue;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; a += data[i + 3]; n++;
        }
      return n ? `rgba(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)},${(a / n / 255).toFixed(2)})` : 'rgba(0,0,0,0)';
    };
    c = [avg(16, 8), avg(8, 21), avg(24, 21)];
    faceCache.set(img, c);
  }
  return c;
}

export class IsoView {
  ox = 0;
  oy = 0;
  /** Where the camera is turning to, in quarter turns (any integer; `rot` is it wrapped to 0-3). */
  private goal = 0;
  /** The camera's current angle in quarter turns: eases toward `goal` so turns flow instead of jumping. */
  angle = 0;
  private turnFrom = 0;
  private turnT = 1;
  private turnDur = 0;
  private camX = NaN;
  private camY = NaN;
  private lastTx = 0;
  private lastTy = 0;
  private lastAngle = 0;
  private gw = 1;
  private gd = 1;

  /** Camera rotation in quarter turns (0-3), so you can see behind things. Controls follow this right away. */
  get rot() {
    return ((this.goal % 4) + 4) % 4;
  }

  /** Is the camera part way through a turn? */
  get turning() {
    return this.angle !== this.goal;
  }

  /** Start turning a quarter to the right (+1) or left (-1); presses during a turn queue up. */
  turn(dir: number) {
    this.turnFrom = this.angle;
    this.goal += dir;
    this.turnT = 0;
    this.turnDur = TURN_TIME * Math.min(1.5, Math.abs(this.goal - this.angle));
  }

  /** Jump straight to a rotation (no animation). */
  snapTo(rot: number) {
    this.goal = this.angle = this.turnFrom = rot;
    this.turnT = 1;
  }

  /** Advance the turn animation. */
  tick(dt: number) {
    if (!this.turning) return;
    this.turnT = Math.min(1, this.turnT + dt / this.turnDur);
    const t = this.turnT, e = t * t * (3 - 2 * t); // ease in and out
    this.angle = t >= 1 ? this.goal : this.turnFrom + (this.goal - this.turnFrom) * e;
  }

  /** A world point (x, z) as seen in the rotated view: turned about the middle of the grid. */
  private vp(x: number, z: number): [number, number] {
    const [c, s] = turnCS(this.angle);
    const dx = x - this.gw / 2, dz = z - this.gd / 2;
    return [dx * c - dz * s, dx * s + dz * c];
  }

  /** A world direction as it points on screen right now. */
  private vdir(dx: number, dz: number): [number, number] {
    const [c, s] = turnCS(this.angle);
    return [dx * c - dz * s, dx * s + dz * c];
  }

  /** A world cell (x, z) as a cell of the rotated view. */
  private vc(x: number, z: number): [number, number] {
    const [vx, vz] = this.vp(x + 0.5, z + 0.5);
    return [vx - 0.5, vz - 0.5];
  }

  constructor(
    public vw: number,
    public vh: number,
  ) {}

  /** Screen position of a world point (cell units, y down). */
  project = (x: number, y: number, z: number, h = this.h): [number, number] => {
    const a = h - y;
    const [vx, vz] = this.vp(x, z);
    return [this.ox + (vx - vz) * TW, this.oy + (vx + vz) * TH - a * BH];
  };
  private h = 10;

  layout(sim: Sim, focus?: { x: number; y: number; z: number }, snap = false) {
    this.h = sim.h;
    this.gw = sim.w;
    this.gd = sim.d;
    let tx: number, ty: number;
    if (focus) {
      // follow the runner, keeping them in the middle of the screen
      const [fvx, fvz] = this.vp(focus.x + 0.5, focus.z + 0.5);
      const fx = (fvx - fvz) * TW;
      const fy = (fvx + fvz) * TH - (sim.h - focus.y - 0.5) * BH;
      tx = this.vw / 2 - fx;
      ty = this.vh / 2 - fy;
    } else {
      // centre the whole grid: bounds of its corners in un-offset screen space
      let minX = Infinity, maxX = -Infinity, minS = Infinity, maxS = -Infinity;
      for (const [x, z] of [[0, 0], [sim.w, 0], [0, sim.d], [sim.w, sim.d]]) {
        const [vx, vz] = this.vp(x, z);
        minX = Math.min(minX, (vx - vz) * TW);
        maxX = Math.max(maxX, (vx - vz) * TW);
        minS = Math.min(minS, (vx + vz) * TH);
        maxS = Math.max(maxS, (vx + vz) * TH);
      }
      tx = this.vw / 2 - (minX + maxX) / 2;
      ty = this.vh / 2 - (minS - sim.h * BH + maxS) / 2 + 10;
    }
    if (snap || Number.isNaN(this.camX)) {
      this.camX = tx;
      this.camY = ty;
    } else {
      if (this.angle !== this.lastAngle) {
        // while the camera turns, pivot on the focus point instead of letting it swing across the screen
        this.camX += tx - this.lastTx;
        this.camY += ty - this.lastTy;
      }
      this.camX += (tx - this.camX) * 0.12;
      this.camY += (ty - this.camY) * 0.12;
    }
    this.lastTx = tx;
    this.lastTy = ty;
    this.lastAngle = this.angle;
    this.ox = Math.round(this.camX);
    this.oy = Math.round(this.camY);
  }

  /** Cell at a screen point on the top face of row `y`. */
  pick(sx: number, sy: number, y: number): { x: number; y: number; z: number } {
    const a = this.h - y;
    const u = (sx - this.ox) / TW;
    const v = (sy - this.oy + a * BH) / TH;
    const vx = (u + v) / 2, vz = (v - u) / 2;
    // back from the rotated view to world cells
    const [c, s] = turnCS(this.angle);
    return { x: Math.floor(vx * c + vz * s + this.gw / 2), y, z: Math.floor(-vx * s + vz * c + this.gd / 2) };
  }

  draw(ctx: CanvasRenderingContext2D, sim: Sim, fx: Fx | null, time: number, opts: ViewOpts = {}) {
    const art = getArt(sim.lv.theme);
    if (!waterCube) {
      waterCube = buildWater(false);
      waterCubeTop = buildWater(true);
    }
    const lv = sim.lv;
    const { w, h, d } = sim;
    this.h = h;
    this.gw = w;
    this.gd = d;
    const items: Item[] = [];
    // everything is placed by its cell in the (possibly rotated) view
    const depth = (x: number, y: number, z: number) => {
      const [vx, vz] = this.vc(x, z);
      return vx + vz + (h - 1 - y);
    };
    const cubeAt = (x: number, y: number, z: number): [number, number] => {
      const [vx, vz] = this.vc(x, z);
      return [this.ox + (vx - vz - 1) * TW, this.oy + (vx + vz) * TH - (h - y) * BH];
    };
    const feetAt = (x: number, y: number, z: number): [number, number] => {
      const [vx, vz] = this.vc(x, z);
      return [this.ox + (vx - vz) * TW, this.oy + (vx + vz + 1) * TH - (h - 1 - y) * BH];
    };
    const layer = opts.layer;
    const dimmed = (y: number) => layer !== undefined && y < layer;
    const turning = this.turning;
    /** A cube sprite at rest; mid-turn the sprites don't fit, so draw its faces in the sprite's colours. */
    const cube = (img: HTMLCanvasElement, x: number, y: number, z: number, cx: number, cy: number) => {
      if (turning) this.drawTurningCube(ctx, img, x, y, z, h);
      else ctx.drawImage(img, cx, cy);
    };

    const push = (k: number, sub: number, fn: () => void, y: number) => {
      items.push({
        key: k * 16 + sub,
        draw: dimmed(y)
          ? () => {
              ctx.globalAlpha = 0.18;
              fn();
              ctx.globalAlpha = 1;
            }
          : fn,
      });
    };

    for (let z = 0; z < d; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = lv.idx(x, y, z);
          const t = lv.tiles[i];
          const k = depth(x, y, z);
          const v = Math.floor(hash3(x, y, z) * 4);
          const [cx, cy] = cubeAt(x, y, z);
          const [fxp, fyp] = feetAt(x, y, z);
          const above = lv.get(x, y - 1, z);
          const exposed = !(isSolid(above) || above === T.TRAP) || y === 0;
          switch (t) {
            case T.BRICK:
            case T.STONE:
            case T.WOOD:
            case T.CRUMBLE:
            case T.TRAP: {
              const img = (exposed ? art.cube : art.cubeBare)[t][v];
              const shake = sim.crumble[i] > 0 ? (Math.sin(time * 70) > 0 ? 1 : -1) : 0;
              push(k, 0, () => {
                cube(img, x, y, z, cx + shake, cy);
                if (sim.burn[i] > 0 && !turning) {
                  ctx.globalAlpha = (1 - sim.burn[i] / BURN_TIME) * 0.7;
                  ctx.drawImage(art.cubeBare[T.STONE][0], cx, cy);
                  ctx.globalAlpha = 1;
                }
              }, y);
              if (!turning && !lowerSolid(lv, x, y, z)) push(k - 0.5, 0, () => ctx.drawImage(art.rock[v], cx, cy + 16), y);
              break;
            }
            case T.PHASE_ON:
            case T.LEVER:
            case T.SWITCH:
            case T.PLATE:
            case T.TRIPWIRE:
            case T.SECRET: {
              const img = (exposed ? art.cube : art.cubeBare)[t][channelOf(lv.meta[i])];
              push(k, 0, () => {
                cube(img, x, y, z, cx, cy);
                if (turning) return;
                // handle / toggle on the front-left face, plate state on top
                if (t === T.LEVER || t === T.SWITCH) drawTriggerState(ctx, sim, i, cx + 8, cy + 20);
                else drawTriggerState(ctx, sim, i, cx + 16, cy + 8);
              }, y);
              if (!turning && !lowerSolid(lv, x, y, z)) push(k - 0.5, 0, () => ctx.drawImage(art.rock[v], cx, cy + 16), y);
              break;
            }
            case T.PHASE_OFF:
              push(k, 1, () => drawGhost(ctx, [this.project(x, y, z, h), this.project(x + 1, y, z, h), this.project(x + 1, y, z + 1, h), this.project(x, y, z + 1, h)], lv.meta[i], time), y);
              break;
            case T.HIDE:
              push(k, 1, () => ctx.drawImage(alcoveSprite(), fxp - 8, fyp - 16), y);
              break;
            case T.HOLE: {
              const rem = sim.holes[i];
              const el = HOLE_TIME - rem;
              let frac = 0;
              if (el < HOLE_DIG) frac = 1 - el / HOLE_DIG;
              else if (rem < HOLE_REFILL) frac = 1 - rem / HOLE_REFILL;
              if (frac > 0) {
                const img = art.cube[T.BRICK][v];
                const sy = Math.round(32 * (1 - frac) * 0.5);
                if (turning) {
                  if (frac > 0.5) push(k, 0, () => this.drawTurningCube(ctx, img, x, y, z, h), y);
                } else push(k, 0, () => ctx.drawImage(img, 0, 0, 32, 32 - sy, cx, cy + sy, 32, 32 - sy), y);
              }
              break;
            }
            case T.FAN:
              push(k, 0, () => cube(art.fanCube[Math.floor(time * 24) % 4], x, y, z, cx, cy), y);
              break;
            case T.JET:
              push(k, 0, () => cube(art.jetCube[sim.jetState(i) ? 1 : 0], x, y, z, cx, cy), y);
              if (!turning && !lowerSolid(lv, x, y, z)) push(k - 0.5, 0, () => ctx.drawImage(art.rock[v], cx, cy + 16), y);
              break;
            case T.LAVA:
              push(k, 0, () => cube(art.lavaCube[Math.floor(time * 6 + x + z) % 4], x, y, z, cx, cy), y);
              if (!turning && !lowerSolid(lv, x, y, z)) push(k - 0.5, 0, () => ctx.drawImage(art.rock[v], cx, cy + 16), y);
              break;
            case T.LADDER: {
              // flat against the block face it climbs, so you can see where it leads
              const wall = sim.ladderWall(x, y, z) ?? [0, -1];
              push(k, 1, () => this.drawLadder(ctx, art, x, y, z, wall[0], wall[1], h), y);
              break;
            }
            case T.HIDDEN_LADDER: {
              if (!opts.showHidden) break;
              const wall = sim.ladderWall(x, y, z) ?? [0, -1];
              push(k, 1, () => {
                ctx.globalAlpha = 0.35;
                this.drawLadder(ctx, art, x, y, z, wall[0], wall[1], h);
                ctx.globalAlpha = 1;
              }, y);
              break;
            }
            case T.BAR:
              push(k, 1, () => drawRope(ctx, sim, art, x, y, z, fxp, fyp, (dx, dz) => this.vdir(dx, dz)), y);
              break;
            case T.EXIT:
              push(k, 1, () => {
                const img = sim.exitOpen ? art.exitOpen[Math.floor(time * 10) % art.exitOpen.length] : art.exitClosed;
                ctx.drawImage(img, fxp - 8, fyp - 26);
              }, y);
              break;
            case T.WATER: {
              const img = above === T.WATER ? waterCube! : waterCubeTop!;
              push(k, 8, () => cube(img, x, y, z, cx, cy), y);
              if (!turning && !lowerSolid(lv, x, y, z)) push(k - 0.5, 0, () => ctx.drawImage(art.rock[v], cx, cy + 16), y);
              break;
            }
          }
          if (lv.items[i]) {
            const code = lv.items[i];
            push(k, 2, () => drawItem(ctx, code, fxp, fyp - 1, time), y);
          }
          if (lv.gold[i]) {
            const bob = Math.round(Math.sin(time * 3 + x + z) * 1.5);
            push(k, 2, () => ctx.drawImage(art.gold[Math.floor(time * 8 + x * 3 + z) % art.gold.length], fxp - 6, fyp - 13 + bob), y);
          }
          if (sim.burn[i] > 0 || sim.jetFlame[i]) {
            const fl = art.flame[Math.floor(time * 14 + x + z) % 4];
            const top = t === T.WOOD ? fyp - 16 - 18 : fyp - 18;
            push(k, 9, () => ctx.drawImage(fl, fxp - 8, top), y);
          }
        }

    for (const t of [...sim.mines, ...sim.decoys]) {
      const one = sim.mines.includes(t as never) ? { mines: [t as Sim['mines'][number]], decoys: [] } : { mines: [], decoys: [t] };
      push(depth(t.x, t.y, t.z), 2, () => drawTraps(ctx, one, (x, y, z) => feetAt(x, y, z), time, art.gold[0]), t.y);
    }
    for (const b of sim.bombs) {
      push(depth(b.x, b.y, b.z), 3, () => {
        const [bx, by] = feetAt(b.x, b.y, b.z);
        drawBomb(ctx, sim, b, bx, by, time);
      }, b.y);
    }

    for (const pr of opts.props ?? []) {
      if (pr.cube) {
        // an overlay that fits the cube's faces: skipped while the camera turns, like the cube sprites
        if (turning) continue;
        const [cx, cy] = cubeAt(pr.x, pr.y, pr.z);
        push(depth(pr.x, pr.y, pr.z), 1, () => ctx.drawImage(pr.img, cx, cy + (pr.dy ?? 0)), pr.y);
      } else {
        const [fx, fy] = feetAt(pr.x, pr.y, pr.z);
        push(depth(pr.x, pr.y, pr.z), 3, () => ctx.drawImage(pr.img, Math.round(fx - pr.img.width / 2), Math.round(fy - pr.img.height + (pr.dy ?? 0))), pr.y);
      }
    }

    if (!opts.noActors) {
      for (const a of [...sim.wardens, sim.player]) {
        if (!a.alive && !(a.kind === 'player' && a.deadTime < 0.25)) continue;
        const p = sim.pos(a);
        const k = Math.max(depth(a.x, a.y, a.z), depth(a.fx, a.fy, a.fz));
        push(k, 4, () => this.drawActor(ctx, art, sim, a, p), Math.round(p.y));
      }
    }

    // warden tracks
    for (const t of sim.tracks) {
      const col = t.kind === 'patrol' ? 'rgba(80,140,255,0.6)' : 'rgba(180,90,240,0.6)';
      for (const i of t.cells) {
        const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
        push(depth(x, y, z) - 0.25, 1, () => {
          const [fx, fy] = feetAt(x, y, z);
          ctx.fillStyle = col;
          ctx.fillRect(fx - 2, fy - 1, 4, 2);
        }, y);
      }
    }

    // the landing spot: on a corner, show where each drop would land
    const lp = sim.player;
    if (!opts.noActors && lp.alive && !lp.moving && support(sim, lp.x, lp.y, lp.z) === S.STAND && onCorner(sim, lp.x, lp.y, lp.z)) {
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const nx = lp.x + dx, nz = lp.z + dz;
        if (!sim.lv.inside(nx, lp.y, nz) || !legalMove(sim, S.STAND, lp.x, lp.y, lp.z, dx, 0, dz) || support(sim, nx, lp.y, nz) !== S.FALL) continue;
        let ly = lp.y;
        while (ly + 1 < h && support(sim, nx, ly, nz) === S.FALL) ly++;
        const onBar = sim.lv.get(nx, ly, nz) === T.BAR;
        push(depth(nx, ly, nz), 3, () => {
          const [fx, fy] = feetAt(nx, ly, nz);
          const pulse = 0.6 + 0.3 * Math.sin(time * 6);
          ctx.strokeStyle = `rgba(255,224,64,${pulse})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (onBar) ctx.rect(fx - 6, fy - 15, 12, 3);
          else {
            ctx.ellipse(fx, fy - 1, 6, 3, 0, 0, Math.PI * 2);
            ctx.moveTo(fx + 2.5, fy - 1);
            ctx.ellipse(fx, fy - 1, 2.5, 1.2, 0, 0, Math.PI * 2);
          }
          ctx.stroke();
        }, ly);
      }
    }

    // aim markers: every brick a dig would hit from here; the one you face is brightest
    const o = !opts.noActors ? digOrigin(sim) : null;
    if (o && (opts.digGuides ?? true)) {
      const pl = sim.player;
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        if (!sim.canDigFrom(o.x, o.y, o.z, dx, dz)) continue;
        // the two blocks on your line (what dig-left / dig-right hit) are brightest
        const onAxis = (dx === pl.fdx && dz === pl.fdz) || (dx === -pl.fdx && dz === -pl.fdz);
        const tx = o.x + dx, ty = o.y + 1, tz = o.z + dz;
        push(depth(tx, ty, tz), 1, () => {
          const pulse = (onAxis ? 0.55 : 0.25) + 0.25 * Math.sin(time * 8);
          const pts = [this.project(tx, ty, tz, h), this.project(tx + 1, ty, tz, h), this.project(tx + 1, ty, tz + 1, h), this.project(tx, ty, tz + 1, h)];
          ctx.strokeStyle = `rgba(96,240,255,${pulse})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + 0.5, py + 0.5) : ctx.moveTo(px + 0.5, py + 0.5)));
          ctx.closePath();
          ctx.stroke();
        }, ty);
      }
    }

    items.sort((p, q) => p.key - q.key);
    for (const it of items) it.draw();

    // faint silhouette so the runner is never lost behind walls
    if (!opts.noActors && sim.player.alive) {
      ctx.globalAlpha = 0.3;
      this.drawActor(ctx, art, sim, sim.player, sim.pos(sim.player));
      ctx.globalAlpha = 1;
    }

    if (fx) fx.draw(ctx, (x, y, z) => this.project(x, y, z, h));
  }

  /** One cell of ladder, standing against the face of the block in direction (wx, wz). */
  private drawLadder(ctx: CanvasRenderingContext2D, art: Art, x: number, y: number, z: number, wx: number, wz: number, h: number) {
    const [rail, dark] = art.pal.ladder.map(css);
    // a plane just off the wall face; the rails run up it either side of the middle
    const cx = x + 0.5 + wx * 0.4, cz = z + 0.5 + wz * 0.4;
    const tx = -wz * 0.3, tz = wx * 0.3;
    const at = (side: number, dy: number) => this.project(cx + tx * side, y + dy, cz + tz * side, h);
    for (let r = 0.125; r < 1; r += 0.25) {
      const [ax, ay] = at(-1, r), [bx, by] = at(1, r);
      pixelLine(ctx, ax, ay + 1, bx, by + 1, dark);
      pixelLine(ctx, ax, ay, bx, by, rail);
    }
    for (const side of [-1, 1]) {
      const [ax, ay] = at(side, 0), [bx, by] = at(side, 1);
      pixelLine(ctx, ax + 1, ay, bx + 1, by, dark);
      pixelLine(ctx, ax, ay, bx, by, rail);
    }
  }

  /** A cube drawn as shaded faces at the current (possibly in-between) camera angle. */
  private drawTurningCube(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x0: number, y: number, z0: number, h: number) {
    const [top, left, right] = faceColors(img);
    const fill = (pts: [number, number][], color: string, edge?: string) => {
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = edge ?? color;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    };
    for (const [nx, nz, ax, az, bx, bz] of SIDES) {
      const [vx, vz] = this.vdir(nx, nz);
      if (vx + vz <= 0.001) continue; // faces away from the camera
      const pts = [
        this.project(x0 + ax, y, z0 + az, h),
        this.project(x0 + bx, y, z0 + bz, h),
        this.project(x0 + bx, y + 1, z0 + bz, h),
        this.project(x0 + ax, y + 1, z0 + az, h),
      ];
      fill(pts, vx - vz < 0 ? left : right);
    }
    const tops = [this.project(x0, y, z0, h), this.project(x0 + 1, y, z0, h), this.project(x0 + 1, y, z0 + 1, h), this.project(x0, y, z0 + 1, h)];
    fill(tops, top, 'rgba(0,0,0,0.25)');
  }

  private drawActor(ctx: CanvasRenderingContext2D, art: Art, sim: Sim, a: Actor, p: { x: number; y: number; z: number }) {
    const [sx, sy] = this.project(p.x + 0.5, p.y + 1, p.z + 0.5);
    const [vdx, vdz] = this.vdir(a.fdx, a.fdz);
    const look = a.kind === 'player' ? runnerLook(sim) : { alpha: 1 };
    if (look.as === 'brick') {
      if (this.turning) this.drawTurningCube(ctx, art.cube[T.BRICK][0], p.x, p.y, p.z, this.h);
      else ctx.drawImage(art.cube[T.BRICK][0], Math.round(sx) - 16, Math.round(sy) - 24);
      return;
    }
    if (look.as === 'ball') {
      // spin the way it rolls on screen: rightward (in view) turns it clockwise
      const [vx, vz] = this.vp(p.x, p.z);
      ctx.drawImage(boulderSprite((vx - vz + p.y * 0.5) * 2.4), Math.round(sx) - 7, Math.round(sy) - 15);
    } else {
      const f = actorFrame(art, sim, look.as === 'warden' ? { ...a, kind: 'warden', color: 0 } : a, vdx > 0 || vdz < 0);
      ctx.globalAlpha = look.alpha;
      ctx.drawImage(f.img, Math.round(sx) - 9, Math.round(sy) - 17 + f.dy);
      ctx.globalAlpha = 1;
    }
    if (a.frozen > 0) {
      ctx.fillStyle = 'rgba(140,220,255,0.45)';
      ctx.fillRect(Math.round(sx) - 6, Math.round(sy) - 16, 12, 16);
    }
    if (a.carrying) ctx.drawImage(art.gold[0], Math.round(sx) - 4, Math.round(sy) - 26, 8, 8);
    if (a.trapped > 0) wardenMarks(ctx, a, Math.round(sx), Math.round(sy) - 16, 'iso');
    else wardenMarks(ctx, a, Math.round(sx), Math.round(sy) - 10, 'iso');
  }
}

/** The four side faces of a cell: outward normal, then the two corners (x, z) it runs between. */
const SIDES: [number, number, number, number, number, number][] = [
  [0, -1, 0, 0, 1, 0],
  [1, 0, 1, 0, 1, 1],
  [0, 1, 1, 1, 0, 1],
  [-1, 0, 0, 1, 0, 0],
];

function lowerSolid(lv: Sim['lv'], x: number, y: number, z: number) {
  for (let yy = y + 1; yy < lv.h; yy++) {
    const t = lv.get(x, yy, z);
    if (t !== T.EMPTY && t !== T.LADDER && t !== T.BAR) return true;
  }
  return false;
}

function drawRope(ctx: CanvasRenderingContext2D, sim: Sim, art: Art, x: number, y: number, z: number, fx: number, fy: number, onScreen: (dx: number, dz: number) => [number, number]) {
  const lv = sim.lv;
  const metal = lv.getMeta(x, y, z) === 1;
  const col = metal ? '#b8c0c8' : css(art.pal.rope[0]);
  const dark = metal ? '#4a5058' : css(art.pal.rope[1]);
  const hy = fy - 14;
  const segs: [number, number][] = [];
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const n = lv.get(x + dx, y, z + dz);
    if (n === T.BAR) segs.push([dx * 0.5, dz * 0.5]); // each rope cell draws half of the link to its neighbour
    else if (n !== T.BAR && n !== T.EMPTY && n !== T.LADDER && n !== T.WATER && n !== T.EXIT) segs.push([dx * 0.5, dz * 0.5]);
    else if (n !== T.BAR) segs.push([dx * 0.35, dz * 0.35]);
  }
  for (const [wx, wz] of segs) {
    const [dx, dz] = onScreen(wx, wz);
    const ex = fx + (dx - dz) * TW, ey = hy + (dx + dz) * TH;
    pixelLine(ctx, fx, hy + 1, ex, ey + 1, dark);
    pixelLine(ctx, fx, hy, ex, ey, col);
  }
  ctx.fillStyle = dark;
  ctx.fillRect(fx - 1, hy - 1, 3, 3);
}

function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string) {
  ctx.fillStyle = color;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= steps; s++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps), 1, 1);
}
