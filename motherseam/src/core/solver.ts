// Reachability solver. Builds a movement graph over the level (including "dig a hole and drop
// through it" moves) and checks that every piece of gold can be collected and the exit reached.
// Wardens are ignored; anything that can burn is treated as unreliable. A crumbling floor counts as
// floor - it holds you as you run across - so a level that needs one twice is only caught by the
// bot's playthrough (every generated and designed level has to pass one).

import { Level, T, channelOf } from './level';
import { deepDigsFrom, deepSpot, type DeepDig } from './deepDig';
import { S, UNSAFE, type World, support, forEachMove, ladderShadowed, computeWind, isFlammable, isPassable, lateralDirs, voidBelow, legalMove } from './rules';

export interface Graph {
  n: number;
  start: Int32Array; // CSR offsets
  edges: Int32Array;
  digEdge: Uint8Array; // which kind of dig the edge needs (DIG), 0 if none
  world: World;
  /** Whether dig moves were allowed when it was built. */
  dig: boolean;
  /** How to do each deep dig (DIG.DEEP edges), keyed `from:to`; only in graphs built with `deep`. */
  deep?: Map<string, DeepDig>;
}

/** Kinds of dig move: dig and drop through; dig, drop into the hole and walk on out; dig, drop in and dig
 * again beside you; the two-layer staircase (dig ahead, step back, dig where you stood, drop in, dig on); or dig
 * through into water and dive (or onto a ladder and climb down); or a deep dig through three layers or more (deepDig.ts). */
export const DIG = { SINGLE: 1, STEP_OUT: 2, TWICE: 3, STAIRS: 4, DIVE: 5, DEEP: 6 } as const;

/** A static World view of a level for the solver. */
export function solverWorld(level: Level): World {
  const { w, h, d } = level;
  const n = w * h * d;
  const wind = new Int8Array(n);
  computeWind(w, h, d, (x, y, z) => level.get(x, y, z), (x, y, z) => level.getMeta(x, y, z), wind);

  // Flammable cells connected to a fire source can't be relied on.
  const unsafe = new Uint8Array(n);
  const queue: number[] = [];
  const mark = (x: number, y: number, z: number) => {
    if (!level.inside(x, y, z)) return;
    const i = level.idx(x, y, z);
    if (unsafe[i]) return;
    if (!isFlammable(level.tiles[i], level.meta[i])) return;
    unsafe[i] = 1;
    queue.push(i);
  };
  const around = (x: number, y: number, z: number, f: (x: number, y: number, z: number) => void) => {
    f(x - 1, y, z); f(x + 1, y, z); f(x, y - 1, z); f(x, y + 1, z); f(x, y, z - 1); f(x, y, z + 1);
  };
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = level.get(x, y, z);
        if (t === T.LAVA) around(x, y, z, mark);
        if (t === T.JET) {
          mark(x, y - 1, z);
          mark(x, y - 2, z);
          around(x, y - 1, z, mark);
        }
      }
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
    around(x, y, z, mark);
  }

  return {
    mode: level.mode, w, h, d,
    tile(x, y, z) {
      if (!level.inside(x, y, z)) return T.STONE;
      const i = level.idx(x, y, z);
      const t = level.tiles[i];
      if (unsafe[i]) return UNSAFE;
      // a hidden ladder is thin air until the last gold is taken (see withLaddersRevealed)
      if (t === T.HIDDEN_LADDER) return T.EMPTY;
      return t;
    },
    wind(x, y, z) {
      return level.inside(x, y, z) ? wind[level.idx(x, y, z)] : -1;
    },
  };
}

function deadly(world: World, x: number, y: number, z: number) {
  return world.tile(x, y, z) === T.LAVA;
}

/**
 * `sink`: include waiting on a cracked floor until it drops you through (the bot only does that as a last resort).
 * `deep`: include deep digs (2D only). They take a search to find, so they're left out unless a level needs them.
 */
export function buildGraph(level: Level, allowDig = true, sink = true, deep = false): Graph {
  const world = solverWorld(level);
  const { w, h, d } = level;
  const n = w * h * d;
  const lists: number[][] = new Array(n);
  const digs: [number, number][][] = new Array(n);
  const blocked = (x: number, y: number, z: number) => deadly(world, x, y, z);

  // A view of the world with a few bricks dug out.
  const holes: number[] = [];
  const dug: World = {
    mode: world.mode, w, h, d,
    tile: (x, y, z) => (level.inside(x, y, z) && holes.includes(level.idx(x, y, z)) ? T.HOLE : world.tile(x, y, z)),
    wind: world.wind,
  };
  const deepDigs = allowDig && deep && level.mode === 'side' ? new Map<string, DeepDig>() : undefined;
  const isBrick = (x: number, y: number, z: number) => level.inside(x, y, z) && level.get(x, y, z) === T.BRICK;
  // the cell above a brick you dig has to be open (a hole you dug a moment ago counts)
  const open = (x: number, y: number, z: number) => level.inside(x, y, z) && (world.tile(x, y, z) === T.EMPTY || level.get(x, y, z) === T.HOLE || holes.includes(level.idx(x, y, z)));
  /** Fall from (x, y, z) through the dug world; the row you land on, or -1 if the fall kills you. */
  const fall = (x: number, y: number, z: number) => {
    let py = y;
    while (support(dug, x, py, z) === S.FALL) {
      if (voidBelow(dug, py) || py + 1 >= h || deadly(dug, x, py + 1, z)) return -1;
      py++;
    }
    return py;
  };

  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = level.idx(x, y, z);
        const out: number[] = [];
        const outDig: [number, number][] = [];
        lists[i] = out;
        digs[i] = outDig;
        if (!isPassable(world.tile(x, y, z)) || deadly(world, x, y, z)) continue;
        const s0 = support(world, x, y, z);
        forEachMove(world, x, y, z, blocked, (nx, ny, nz) => {
          // only plan moves the controls can actually make
          if (ny === y && ladderShadowed(world, s0, x, y, z, nx - x, nz - z)) return;
          out.push(level.idx(nx, ny, nz));
        });
        // standing on a cracked floor you can always wait for it to give way, and drop through
        if (sink && s0 === S.STAND && level.get(x, y + 1, z) === T.CRUMBLE) {
          holes.push(level.idx(x, y + 1, z));
          const py = fall(x, y, z);
          holes.pop();
          if (py > y) out.push(level.idx(x, py, z));
        }
        if (!allowDig) continue;
        const s = support(world, x, y, z);
        if (s !== S.STAND && s !== S.LADDER) continue;
        if (deepDigs && deepSpot(world, x, y))
          for (const dd of deepDigsFrom(level, world, x, y)) {
            outDig.push([dd.to, DIG.DEEP]);
            deepDigs.set(`${i}:${dd.to}`, dd);
          }
        for (const [dx, dz] of lateralDirs(level.mode)) {
          const ax = x + dx, az = z + dz;
          if (!isBrick(ax, y + 1, az) || !open(ax, y, az)) continue;
          // step into the space above the hole and fall
          holes.push(level.idx(ax, y + 1, az));
          const py = fall(ax, y, az);
          if (py > y + 1) outDig.push([level.idx(ax, py, az), DIG.SINGLE]);
          else if (py === y + 1 && (support(dug, ax, py, az) === S.SURFACE || dug.tile(ax, py + 1, az) === T.LADDER) && !deadly(dug, ax, py + 1, az)) {
            // our hole opens onto water or the top of a ladder: dive, or climb on down
            outDig.push([level.idx(ax, py + 1, az), DIG.DIVE]);
          } else if (py === y + 1) {
            // we land in our own hole: fine if we can carry on out of it before it fills -
            // step out the far side, or dig on down beside us (straight on, so the move points the way we dig)
            {
              const ex = dx, ez = dz;
              const nx = ax + ex, nz = az + ez;
              if (legalMove(dug, S.STAND, ax, py, az, ex, 0, ez) && !deadly(dug, nx, py, nz)) {
                const ly = fall(nx, py, nz);
                if (ly >= 0) outDig.push([level.idx(nx, ly, nz), DIG.STEP_OUT]);
              }
              if (isBrick(nx, py + 1, nz) && open(nx, py, nz)) {
                holes.push(level.idx(nx, py + 1, nz));
                const ly = fall(nx, py, nz);
                if (ly > py + 1) outDig.push([level.idx(nx, ly, nz), DIG.TWICE]);
                holes.pop();
              }
            }
          }
          holes.pop();
          // staircase through two layers: dig ahead, step back and dig the brick you stood on, drop
          // into it, then dig on through the second layer below the first hole
          const bx = x - dx, bz = z - dz;
          if (open(x, y, z) && isBrick(x, y + 1, z) && isBrick(ax, y + 2, az) && level.inside(bx, y, bz) && isPassable(world.tile(bx, y, bz)) && support(world, bx, y, bz) === S.STAND && isPassable(world.tile(x, y + 2, z)) === false) {
            holes.push(level.idx(ax, y + 1, az), level.idx(x, y + 1, z), level.idx(ax, y + 2, az));
            const ly = fall(ax, y + 1, az);
            if (ly > y + 2) outDig.push([level.idx(ax, ly, az), DIG.STAIRS]);
            holes.length = 0;
          }
        }
      }

  let total = 0;
  for (let i = 0; i < n; i++) total += lists[i].length + digs[i].length;
  const start = new Int32Array(n + 1);
  const edges = new Int32Array(total);
  const digEdge = new Uint8Array(total);
  let k = 0;
  for (let i = 0; i < n; i++) {
    start[i] = k;
    for (const j of lists[i]) edges[k++] = j;
    for (const [j, kind] of digs[i]) {
      digEdge[k] = kind;
      edges[k++] = j;
    }
  }
  start[n] = k;
  return { n, start, edges, digEdge, world, dig: allowDig, deep: deepDigs };
}

export function reach(g: Graph, from: number): Uint8Array {
  const seen = new Uint8Array(g.n);
  if (from < 0) return seen;
  const q = [from];
  seen[from] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const j = g.edges[k];
      if (!seen[j]) {
        seen[j] = 1;
        q.push(j);
      }
    }
  }
  return seen;
}

/** Cells that can reach `to`. */
export function reachBack(g: Graph, to: number): Uint8Array {
  const rev: number[][] = Array.from({ length: g.n }, () => []);
  for (let i = 0; i < g.n; i++) for (let k = g.start[i]; k < g.start[i + 1]; k++) rev[g.edges[k]].push(i);
  const seen = new Uint8Array(g.n);
  const q = [to];
  seen[to] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    for (const j of rev[q[qi]]) {
      if (!seen[j]) {
        seen[j] = 1;
        q.push(j);
      }
    }
  }
  return seen;
}

export interface SolveResult {
  ok: boolean;
  reason: string;
  /** True if the level can't be finished without digging. */
  needsDig: boolean;
  /** True if it takes a deep dig: brick three or more layers thick to get through. */
  needsDeep?: boolean;
}

export function solve(level: Level): SolveResult {
  const plain = solveWith(level, false);
  if (plain.ok || level.mode !== 'side') return plain;
  const deep = solveWith(level, true);
  return deep.ok ? { ...deep, needsDeep: true } : deep; // the deeper look gives the truer reason
}

function solveWith(level: Level, deep: boolean): SolveResult {
  let lv = level;
  let res = check(lv, buildGraph(lv, true, true, deep));
  if (!res.ok) {
    // maybe it needs a lever, switch or plate: fire every trigger we can reach, then look again
    const fired = withReachableTriggersFired(level, deep);
    if (fired) {
      const again = check(fired, buildGraph(fired, true, true, deep));
      if (again.ok) {
        lv = fired;
        res = again;
      }
    }
  }
  if (!res.ok) return { ...res, needsDig: false };
  const noDig = check(lv, buildGraph(lv, false));
  return { ok: true, reason: 'Solvable', needsDig: !noDig.ok };
}

/** Cells you stand in to set off each trigger: on top of a floor trigger, or beside a wall one. */
export function triggerSpots(level: Level, world = solverWorld(level)): { trigger: number; spot: number; face?: [number, number] }[] {
  const out: { trigger: number; spot: number; face?: [number, number] }[] = [];
  const dirs = level.mode === 'iso' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]];
  for (let z = 0; z < level.d; z++)
    for (let y = 0; y < level.h; y++)
      for (let x = 0; x < level.w; x++) {
        const t = level.get(x, y, z);
        const trigger = level.idx(x, y, z);
        if (t === T.PLATE || t === T.SECRET) {
          if (y > 0 && isPassable(level.get(x, y - 1, z))) out.push({ trigger, spot: level.idx(x, y - 1, z) });
        } else if (t === T.LEVER || t === T.SWITCH) {
          for (const [dx, dz] of dirs) {
            const sx = x - dx, sz = z - dz;
            if (!level.inside(sx, y, sz) || !isPassable(level.get(sx, y, sz))) continue;
            if (support(world, sx, y, sz) === S.FALL) continue;
            out.push({ trigger, spot: level.idx(sx, y, sz), face: [dx, dz] });
          }
        }
      }
  return out;
}

/** The level as it is once the last gold is taken: hidden ladders become ladders (null if it has none). */
export function withLaddersRevealed(level: Level): Level | null {
  if (!level.tiles.includes(T.HIDDEN_LADDER)) return null;
  const out = level.clone();
  for (let i = 0; i < out.tiles.length; i++) if (out.tiles[i] === T.HIDDEN_LADDER) out.tiles[i] = T.LADDER;
  return out;
}

/** A copy of the level with every trigger reachable from the start fired once (null if there are none). */
export function withReachableTriggersFired(level: Level, deep = false): Level | null {
  // keep firing newly reachable triggers (a lever's bridge may lead to a plate that opens a gate...)
  let out: Level | null = null;
  const fired = new Set<number>();
  for (let round = 0; round < 4; round++) {
    const cur: Level = out ?? level;
    const spots = triggerSpots(cur);
    const g = buildGraph(cur, true, true, deep);
    const p = cur.player;
    const r = reach(g, cur.idx(p.x, p.y, p.z));
    const channels = new Set<number>();
    for (const s of spots) {
      const ch = channelOf(cur.meta[s.trigger]);
      if (r[s.spot] && !fired.has(ch)) channels.add(ch);
    }
    if (!channels.size) break;
    const next = cur.clone();
    for (const ch of channels) fired.add(ch);
    for (let i = 0; i < next.tiles.length; i++) {
      const t = next.tiles[i];
      if ((t === T.PHASE_ON || t === T.PHASE_OFF) && channels.has(channelOf(next.meta[i]))) next.tiles[i] = t === T.PHASE_ON ? T.PHASE_OFF : T.PHASE_ON;
    }
    out = next;
  }
  return out;
}

function check(level: Level, g: Graph): { ok: boolean; reason: string } {
  const p = level.player;
  if (!level.inside(p.x, p.y, p.z)) return { ok: false, reason: 'No runner start' };
  if (!isPassable(level.get(p.x, p.y, p.z))) return { ok: false, reason: 'Runner starts inside a wall' };
  const startIdx = level.idx(p.x, p.y, p.z);
  const golds: number[] = [];
  const exits: number[] = [];
  for (let i = 0; i < g.n; i++) {
    if (level.gold[i]) golds.push(i);
    if (level.tiles[i] === T.EXIT) exits.push(i);
  }
  if (!exits.length) return { ok: false, reason: 'No exit' };
  const fromStart = reach(g, startIdx);
  for (const gi of golds) if (!fromStart[gi]) return { ok: false, reason: `Gold at ${fmt(level, gi)} can't be reached` };
  const reachSets = golds.map((gi) => reach(g, gi));
  // every pair of gold must be collectable in some order
  for (let a = 0; a < golds.length; a++)
    for (let b = a + 1; b < golds.length; b++)
      if (!reachSets[a][golds[b]] && !reachSets[b][golds[a]])
        return { ok: false, reason: `Gold at ${fmt(level, golds[a])} and ${fmt(level, golds[b])} can't both be taken` };
  // the run for the exit starts from the last gold, by which time any hidden ladders are out
  const revealed = withLaddersRevealed(level);
  const gOut = revealed ? buildGraph(revealed, g.dig, true, !!g.deep) : g;
  const outSets = revealed ? golds.map((gi) => reach(gOut, gi)) : reachSets;
  const startOut = revealed ? reach(gOut, startIdx) : fromStart;
  const ok = exits.some((e) => (golds.length ? outSets.every((r) => r[e]) : startOut[e]));
  if (!ok) return { ok: false, reason: 'Exit unreachable after collecting gold' };
  return { ok: true, reason: 'Solvable' };
}

function fmt(level: Level, i: number) {
  const { w, h } = level;
  const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
  return level.mode === 'iso' ? `${x},${y},${z}` : `${x},${y}`;
}

export interface PuzzleStats {
  /** Gold that can't be reached from the start without digging. */
  digGold: number[];
  /** Pairs of gold you can only take in one order (drops and digs you can't climb back up). */
  oneWay: number;
  /** Cells you can get into but never get out of to the exit: places a careless move gets you stuck. */
  traps: number;
  /** How much thinking the level asks for (0 = just walk around and pick things up). */
  score: number;
}

/** Measure how much of a puzzle a (solvable) level is, from its static movement graph. */
export function puzzleStats(level: Level): PuzzleStats {
  const g = buildGraph(level, true);
  const g0 = buildGraph(level, false);
  const p = level.player;
  const start = level.idx(p.x, p.y, p.z);
  const golds: number[] = [];
  let exit = -1;
  for (let i = 0; i < g.n; i++) {
    if (level.gold[i]) golds.push(i);
    if (level.tiles[i] === T.EXIT) exit = i;
  }
  const walk = reach(g0, start);
  const digGold = golds.filter((i) => !walk[i]);
  const sets = golds.map((i) => reach(g, i));
  let oneWay = 0;
  for (let a = 0; a < golds.length; a++)
    for (let b = a + 1; b < golds.length; b++) if (sets[a][golds[b]] !== sets[b][golds[a]]) oneWay++;
  let traps = 0;
  if (exit >= 0) {
    const fromStart = reach(g, start);
    const toExit = reachBack(g, exit);
    for (let i = 0; i < g.n; i++) if (fromStart[i] && !toExit[i] && support(g.world, i % level.w, Math.floor(i / level.w) % level.h, Math.floor(i / (level.w * level.h))) !== S.FALL) traps++;
  }
  const score = digGold.length + 0.5 * Math.min(oneWay, 8) + Math.min(traps, 30) / 15;
  return { digGold, oneWay, traps, score };
}
