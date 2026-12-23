// Big 2D levels: the follow camera, the design gate's size rule, thumbnails that fit their box, and
// proof that the sim, solver and bot work on a map far past 28 x 16 (and how fast).
import { describe, it, expect } from 'vitest';
import { levelFromRows } from '../src/core/level';
import { Sim } from '../src/core/sim';
import { solve } from '../src/core/solver';
import { autoplay } from '../src/core/bot';
import { FollowCam, fitZoom, minimapScale, LEAD_X, EDGE_MARGIN } from '../src/render/camera';
import { thumbnail, thumbLayout } from '../src/render/minimap';
import { SideView } from '../src/render/sideView';
import { mapShapeProblem, botTimeFor, BOT_TIME } from '../src/levels/design';
import { parseSideSize } from '../src/scenes/editor';
import { bigRows } from './fixtures/big';
import { likeness } from './helpers';

const VW = 640, VH = 336;
const DT = 1 / 60;

describe('follow camera', () => {
  const big = () => new FollowCam(VW, VH, 60 * 16, 30 * 16);

  it('centres a map smaller than the view, wherever the runner is', () => {
    const c = new FollowCam(VW, VH, 28 * 16, 16 * 16);
    c.snap(10, 10);
    expect(c.offset()).toEqual({ ox: Math.floor((VW - 448) / 2), oy: Math.floor((VH - 256) / 2) });
    c.update(DT, 400, 200);
    expect(c.offset()).toEqual({ ox: 96, oy: 40 });
  });

  it('never shows past the edge of the map', () => {
    const c = big();
    c.snap(0, 0);
    expect(c.offset()).toEqual({ ox: 0, oy: 0 });
    c.snap(60 * 16, 30 * 16);
    expect(c.offset()).toEqual({ ox: VW - 960, oy: VH - 480 });
    // and stays inside while following and panning
    for (let i = 0; i < 300; i++) c.update(DT, 60 * 16, 30 * 16, i < 150 ? { x: 1, y: 1 } : null);
    const { ox, oy } = c.offset();
    expect(ox).toBeGreaterThanOrEqual(VW - 960);
    expect(oy).toBeGreaterThanOrEqual(VH - 480);
    expect(ox).toBeLessThanOrEqual(0);
    expect(oy).toBeLessThanOrEqual(0);
  });

  it('glides after the runner rather than jumping', () => {
    const c = big();
    c.snap(480, 240);
    c.update(DT, 480 + 48, 240); // three cells in one frame: under the snap distance
    expect(c.x).toBeGreaterThan(480);
    expect(c.x).toBeLessThan(480 + 20);
    for (let i = 0; i < 120; i++) c.update(DT, 480 + 48, 240);
    expect(Math.abs(c.x - (480 + 48 + c.leadX))).toBeLessThan(2);
  });

  it('leads a little the way the runner is going', () => {
    const c = new FollowCam(VW, VH, 200 * 16, 30 * 16);
    let x = 1000;
    c.snap(x, 240);
    // walking right at running speed (a cell every 0.14s): the camera sits ahead, less the lag of the glide
    const v = 16 / 0.14 / 60;
    for (let i = 0; i < 180; i++) c.update(DT, (x += v), 240);
    expect(c.leadX).toBeGreaterThan(LEAD_X * 0.95);
    expect(c.x - x).toBeGreaterThan(LEAD_X * 0.4);
    expect(c.x - x).toBeLessThanOrEqual(LEAD_X);
    for (let i = 0; i < 180; i++) c.update(DT, (x -= v), 240); // and back left
    expect(x - c.x).toBeGreaterThan(LEAD_X * 0.4);
    // stopping keeps the sideways lead (no swinging back every time you pause)
    const lead = c.leadX;
    for (let i = 0; i < 60; i++) c.update(DT, x, 240);
    expect(c.leadX).toBeCloseTo(lead, 0);
  });

  it('keeps a fast-falling runner on screen', () => {
    const c = new FollowCam(VW, VH, 60 * 16, 200 * 16);
    let y = 40;
    c.snap(480, y);
    for (let i = 0; i < 60; i++) {
      c.update(DT, 480, (y += 7)); // faster than any fall
      expect(y - c.y).toBeLessThanOrEqual(VH / 2 - EDGE_MARGIN + 0.001);
    }
  });

  it('snaps on a restart or teleport', () => {
    const c = big();
    c.snap(100, 100);
    c.update(DT, 900, 400);
    expect(c.x).toBe(c.clampX(900));
    expect(c.y).toBe(c.clampY(400));
  });

  it('look-around pans freely, then the camera glides back to the runner', () => {
    const c = big();
    c.snap(160, 240);
    for (let i = 0; i < 60; i++) c.update(DT, 160, 240, { x: 1, y: 0 });
    expect(c.looking).toBe(true);
    expect(c.x).toBeGreaterThan(c.clampX(160) + 300);
    const away = c.x;
    c.update(DT, 160, 240, null);
    expect(c.looking).toBe(false);
    expect(c.x).toBeLessThan(away);
    for (let i = 0; i < 240; i++) c.update(DT, 160, 240, null);
    expect(c.x).toBeCloseTo(c.clampX(160), 0);
  });

  it('offsets are whole pixels so the art stays crisp', () => {
    const c = big();
    c.snap(333.3, 211.7);
    for (let i = 0; i < 10; i++) c.update(DT, 333.3 + i * 1.37, 211.7);
    const { ox, oy } = c.offset();
    expect(Number.isInteger(ox) && Number.isInteger(oy)).toBe(true);
  });
});

describe('zoom to fit and minimap scale', () => {
  it('a level that fits stays at 1x', () => expect(fitZoom(448, 256, VW, VH)).toBe(1));
  it('uses a crisp fraction where it comes close to fitting', () => {
    expect(fitZoom(60 * 16 + 16, 30 * 16 + 16, VW, VH)).toBe(0.5);
    expect(fitZoom(120 * 16 + 16, 60 * 16 + 16, VW, VH)).toBe(0.25);
  });
  it('otherwise the exact fit, never too big for the screen', () => {
    for (const [w, h] of [[40, 24], [28, 32], [56, 20], [120, 60], [300, 20], [20, 300]]) {
      const fw = w * 16 + 16, fh = h * 16 + 16;
      const s = fitZoom(fw, fh, VW, VH);
      expect(fw * s).toBeLessThanOrEqual(VW + 0.001);
      expect(fh * s).toBeLessThanOrEqual(VH + 0.001);
      expect(s).toBeGreaterThanOrEqual(Math.min(VW / fw, VH / fh) * 0.75);
    }
  });
  it('minimap cells are whole pixels when they fit, and shrink below one for huge maps', () => {
    expect(minimapScale(40, 24, 168, 96)).toBe(3);
    expect(minimapScale(120, 60, 168, 96)).toBe(1);
    expect(minimapScale(500, 50, 168, 96)).toBeCloseTo(168 / 500);
  });
});

describe('thumbnails', () => {
  /** A canvas stand-in that records the extent of everything drawn. */
  function recorder() {
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const grow = (x: number, y: number, w: number, h: number) => {
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + w);
      box.y1 = Math.max(box.y1, y + h);
    };
    const ctx = { fillStyle: '', strokeStyle: '', fillRect: grow, strokeRect: grow } as unknown as CanvasRenderingContext2D;
    return { ctx, box };
  }

  it('every size fits the contact sheet box a 28 x 16 level fills', () => {
    const BOX_W = 112, BOX_H = 64;
    for (const [w, h] of [[28, 16], [40, 24], [28, 32], [56, 20], [60, 30], [120, 60], [400, 16], [28, 200]]) {
      const lv = levelFromRows(bigRows(w, h, { wardens: true }), 'jungle', 'big');
      const { ctx, box } = recorder();
      thumbnail(ctx, lv, 100, 50, BOX_W, BOX_H, 4);
      expect([w, h, box.x0 >= 100, box.y0 >= 50, box.x1 <= 100 + BOX_W + 1e-6, box.y1 <= 50 + BOX_H + 1e-6]).toEqual([w, h, true, true, true, true]);
    }
    // a normal level is drawn exactly as before: 4 pixels a cell, filling the box
    expect(thumbLayout(28, 16, BOX_W, BOX_H, 4)).toEqual({ px: 4, x: 0, y: 0 });
  });
});

describe('design gate: map size', () => {
  it('accepts 28 x 16 and any bigger rectangle', () => {
    for (const [w, h] of [[28, 16], [40, 24], [28, 32], [56, 20], [60, 30]]) expect(mapShapeProblem(bigRows(w, h))).toBeNull();
  });
  it('rejects a ragged map', () => {
    const rows = bigRows(40, 24);
    rows[5] = rows[5].slice(0, 39);
    expect(mapShapeProblem(rows)).toMatch(/ragged/);
  });
  it('rejects a map smaller than 28 x 16', () => {
    expect(mapShapeProblem(bigRows(27, 16))).toMatch(/smaller/);
    expect(mapShapeProblem(bigRows(28, 15))).toMatch(/smaller/);
  });
  it('neighbours of different sizes count as different shapes', () => {
    const a = levelFromRows(bigRows(28, 16), 'jungle', 'a'), b = levelFromRows(bigRows(40, 24), 'jungle', 'b');
    expect(likeness(a, b)).toBe(0);
    expect(likeness(a, a)).toBe(1);
  });
  it('the editor reads a size typed as 40x24, 40 24 or 40,24', () => {
    expect(parseSideSize('40x24')).toEqual({ w: 40, h: 24 });
    expect(parseSideSize(' 56 20 ')).toEqual({ w: 56, h: 20 });
    expect(parseSideSize('28,32')).toEqual({ w: 28, h: 32 });
    expect(parseSideSize('40')).toBeNull();
    expect(parseSideSize('3x3')).toBeNull();
  });
});

describe('a 60 x 30 level', () => {
  const level = levelFromRows(bigRows(60, 30), 'jungle', 'Big 60x30');

  it('builds at full size', () => {
    expect([level.w, level.h]).toEqual([60, 30]);
    expect(level.goldCount()).toBeGreaterThan(20);
  });

  it('the solver solves it, quickly', () => {
    const t0 = performance.now();
    const r = solve(level);
    const ms = performance.now() - t0;
    expect(r.reason).toBe('Solvable');
    expect(ms).toBeLessThan(2000);
  });

  it('gets more bot time than a 28 x 16 level, which keeps exactly the old 300s', () => {
    expect(BOT_TIME).toBe(300);
    expect(botTimeFor(levelFromRows(bigRows(28, 16), 'jungle', 'n'))).toBe(300);
    expect(botTimeFor({ w: 20, h: 12 })).toBe(300);
    expect(botTimeFor(level)).toBeCloseTo(300 * (60 * 30) / (28 * 16));
    expect(botTimeFor(level, 30)).toBeGreaterThan(30);
  });

  it('the bot wins it without wardens, in its time', () => {
    const t0 = performance.now();
    const r = autoplay(level, { maxTime: botTimeFor(level) });
    const ms = performance.now() - t0;
    expect(r.reason).toBe('won');
    expect(ms).toBeLessThan(60_000);
  }, 120_000);

  it('the view only draws the cells on screen', () => {
    const sim = new Sim(level);
    const v = new SideView(VW, VH);
    expect(v.fits(sim)).toBe(false);
    v.place(sim, -320, -100);
    const c = v.visibleCells(sim);
    // a screenful plus a cell's margin, not the whole map
    expect(c.x0).toBeLessThanOrEqual(20);
    expect(c.x1).toBeGreaterThanOrEqual(Math.ceil((320 + VW) / 16));
    expect(c.x1 - c.x0).toBeLessThan(45);
    expect(c.y1 - c.y0).toBeLessThan(26);
  });
});

// Where performance bends: BIG_PERF=1 npx vitest run test/bigLevels.test.ts
describe.runIf(process.env.BIG_PERF)('performance by size', () => {
  it('solver and bot timings', () => {
    const rows: string[] = [];
    for (const [w, h] of [[28, 16], [40, 24], [60, 30], [120, 60], [240, 120]]) {
      const lv = levelFromRows(bigRows(w, h), 'jungle', `${w}x${h}`);
      let t0 = performance.now();
      const r = solve(lv);
      const solveMs = performance.now() - t0;
      t0 = performance.now();
      const b = autoplay(lv, { maxTime: 6000 });
      const botMs = performance.now() - t0;
      const sim = new Sim(lv);
      t0 = performance.now();
      for (let i = 0; i < 600; i++) sim.update(1 / 60, { dirs: [], digLeft: false, digRight: false });
      const tickUs = ((performance.now() - t0) / 600) * 1000;
      rows.push(`${w}x${h}: solve ${r.ok ? 'ok' : r.reason} ${solveMs.toFixed(0)}ms | bot ${b.reason} in ${b.time.toFixed(0)}s game time, ${botMs.toFixed(0)}ms wall | sim tick ${tickUs.toFixed(0)}us`);
    }
    console.log(rows.join('\n'));
  }, 1_800_000);
});

describe('look-around pauses the world', () => {
  /** Just enough of the game for the play scene to run headless, with some keys held down. */
  function fakeGame(held: Set<string>) {
    const input = {
      mouse: { x: 0, y: 0, px: 0, py: 0, down: false, right: false, pressed: false, rightPressed: false, released: false, wheel: 0 },
      isDown: (...c: string[]) => c.some((k) => held.has(k)),
      wasPressed: () => false,
      wasReleased: () => false,
      pressOrder: (...c: string[]) => (c.some((k) => held.has(k)) ? 1 : 0),
      pressedCodes: () => [],
      consume: () => {},
    };
    return { input, synth: { muted: true, tone: () => {} }, time: 0, go: () => {} } as unknown as import('../src/game/game').Game;
  }

  it('wardens and the clock stand still while T is held, and carry on exactly when it is let go', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    const held = new Set<string>();
    const level = levelFromRows(bigRows(60, 30, { wardens: true }), 'jungle', 'look');
    const scene = new PlayScene(fakeGame(held), { kind: 'test', level, back: { update() {}, draw() {} } });
    const s = scene as unknown as { state: string; sim: Sim; cam: FollowCam; update(dt: number): void };
    s.state = 'play';
    const sim = s.sim;
    const state = () => JSON.stringify({ t: sim.time, wardens: sim.wardens.map((m) => [m.x, m.y, m.fx, m.fy, m.t, m.moving, m.anim]), player: sim.pos(sim.player), holes: Array.from(sim.holes) });
    // let the wardens get going: they do move when nobody is looking
    const start = sim.wardens.map((m) => sim.pos(m));
    for (let i = 0; i < 120; i++) scene.update(DT);
    expect(sim.wardens.some((m, k) => sim.pos(m).x !== start[k].x || sim.pos(m).y !== start[k].y)).toBe(true);
    const frozen = state();
    // hold T and push the arrows about: nothing in the level moves, but the camera does
    held.add('KeyT');
    held.add('ArrowRight');
    for (let i = 0; i < 120; i++) scene.update(DT);
    held.delete('ArrowRight');
    held.add('ArrowUp');
    for (let i = 0; i < 60; i++) scene.update(DT);
    expect(state()).toBe(frozen);
    expect(s.cam.looking).toBe(true);
    // let go: it picks up exactly where it left off
    held.clear();
    scene.update(DT);
    expect(sim.time).toBeCloseTo(JSON.parse(frozen).t + DT, 9);
    for (let i = 0; i < 60; i++) scene.update(DT);
    expect(state()).not.toBe(frozen);
  });
});
