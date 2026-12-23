// Deep digs: getting down through brick three or more layers thick. One hole only takes you one layer
// down, and you can't dig straight below yourself, so you have to open a wedge: a row of holes, then a
// shorter row beneath it, and so on, and be out of the bottom before the top fills back in over you.
//
// The solver's ordinary dig moves (one hole, two holes, the two-layer staircase) are fixed patterns. This
// is a search instead, played out against the clock, so it finds the wedge whatever stone is in the way
// and never promises one there isn't time for. It's slower, so it only runs for levels that need it.

import { T, type Level } from './level';
import { S, support, type World } from './rules';

export interface DeepAct {
  act: 'dig' | 'move';
  dx: number;
  /** The cell the runner is in when it does this. */
  at: number;
}

export interface DeepDig {
  to: number;
  time: number;
  digs: number;
  acts: DeepAct[];
}

// A little slower than the sim's own timings (0.22 to dig, 0.14 to walk, 0.075 a cell to fall): nobody
// chains moves frame-perfectly.
const DIG_T = 0.26;
const WALK_T = 0.16;
const FALL_T = 0.09;
/** How long a hole can be counted on (they last 6.5 seconds). */
const OPEN_T = 5.8;
/** How far to either side a wedge may spread, and how many holes it may take. */
const SPREAD = 7;
const MAX_DIGS = 16;
const MAX_STATES = 6000;

interface State {
  x: number;
  y: number;
  t: number;
  digs: number;
  holes: Map<number, number>;
  prev: State | null;
  acts: DeepAct[];
}

/** Every deep dig that can be started from this cell (2D levels only): where it comes out, and how it's done. */
export function deepDigsFrom(level: Level, world: World, x0: number, y0: number): DeepDig[] {
  const { w, h } = level;
  const idx = (x: number, y: number) => y * w + x;
  const brick = (x: number, y: number) => x >= 0 && x < w && y < h && world.tile(x, y, 0) === T.BRICK;
  const out = new Map<number, DeepDig>();
  let holes = new Map<number, number>();
  const view: World = {
    mode: world.mode, w, h, d: 1,
    tile: (x, y, z) => (holes.has(idx(x, y)) && x >= 0 && x < w ? T.HOLE : world.tile(x, y, z)),
    wind: world.wind,
  };
  const open = (x: number, y: number) => {
    const t = view.tile(x, y, 0);
    return t === T.EMPTY || t === T.HOLE;
  };
  // earliest first, in tenths of a second: near enough to Dijkstra, and every state is timed exactly
  const queue: State[][] = [];
  const push = (s: State) => (queue[Math.round(s.t * 20)] ??= []).push(s);
  const seen = new Set<string>();
  push({ x: x0, y: y0, t: 0, digs: 0, holes, prev: null, acts: [] });
  let count = 0;
  for (let b = 0; b < queue.length; b++)
    for (const s of queue[b] ?? []) {
      // only holes in this row and below can still matter, except the one over our head: we're past it
      const key = `${s.x},${s.y}:${[...s.holes.keys()].filter((i) => i >= idx(0, s.y)).sort((p, q) => p - q).join()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const over = s.holes.get(idx(s.x, s.y));
      if (over !== undefined && s.t - over > OPEN_T) continue; // it has closed on us
      if (++count > MAX_STATES) return [...out.values()];
      holes = s.holes;
      const at = idx(s.x, s.y);
      for (const dx of [-1, 1]) {
        const nx = s.x + dx;
        if (nx < 0 || nx >= w || Math.abs(nx - x0) > SPREAD || !open(nx, s.y)) continue;
        // a row of holes is only any use joined up: each new one goes beside the last
        const below = [...s.holes.keys()].filter((i) => Math.floor(i / w) === s.y + 1).map((i) => i % w);
        const joined = !below.length || below.includes(nx - 1) || below.includes(nx + 1);
        if (s.digs < MAX_DIGS && joined && brick(nx, s.y + 1) && !s.holes.has(idx(nx, s.y + 1))) {
          const dug = new Map(s.holes);
          dug.set(idx(nx, s.y + 1), s.t);
          push({ x: s.x, y: s.y, t: s.t + DIG_T, digs: s.digs + 1, holes: dug, prev: s, acts: [...s.acts, { act: 'dig', dx, at }] });
        }
        if (!s.digs) continue; // the first thing done is always a dig
        // walk (or drop) that way
        let y = s.y;
        let t = s.t + WALK_T;
        let dead = false;
        while (support(view, nx, y, 0) === S.FALL) {
          y++;
          t += FALL_T;
          if (y >= h || world.tile(nx, y, 0) === T.LAVA) { dead = true; break; }
        }
        if (dead) continue;
        // every hole we're standing in or passed through has to still be open
        let shut = false;
        for (let yy = s.y; yy <= y; yy++) {
          const o = s.holes.get(idx(nx, yy));
          if (o !== undefined && t - o > OPEN_T) shut = true;
        }
        if (shut) continue;
        const acts: DeepAct[] = [...s.acts, { act: 'move', dx, at }];
        const j = idx(nx, y);
        if (!s.holes.has(j) && y > y0) {
          // out of the brick, into the level again
          const had = out.get(j);
          if (s.digs >= 3 && (!had || had.time > t)) out.set(j, { to: j, time: t, digs: s.digs, acts });
          continue;
        }
        push({ x: nx, y, t, digs: s.digs, holes: s.holes, prev: s, acts });
      }
      // holes that have closed are brick again
      if (s.digs) for (const [i, o] of s.holes) if (s.t - o > OPEN_T) { const c = new Map(s.holes); c.delete(i); s.holes = c; }
    }
  return [...out.values()];
}

/** Could a deep dig start here at all: standing beside brick with more brick right under it? */
export function deepSpot(world: World, x: number, y: number): boolean {
  if (support(world, x, y, 0) !== S.STAND) return false;
  return [-1, 1].some((dx) => world.tile(x + dx, y + 1, 0) === T.BRICK && world.tile(x + dx, y + 2, 0) === T.BRICK);
}
