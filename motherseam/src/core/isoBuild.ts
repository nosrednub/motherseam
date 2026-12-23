// Isometric level construction, following the classic iso digger rules:
// a 3D grid of brick walkways you run along in four directions; ladders are the only way up;
// hand-over-hand bars stick out from walkway ends (you can't grab them from the side);
// you can only fall off corners. So levels are mazes of narrow walkways between junction pads,
// with the odd wider plaza — wardens walk set tracks along them, which is what makes trapping work.

import { Rng } from '@games/engine';
import { Level, T, FAN_DIR, fanMeta } from './level';

/** Helpers for laying out iso levels by hand (tutorials) or procedurally. */
export class IsoBuilder {
  constructor(public lv: Level) {}

  /** One walkway block: diggable brick on top of a stone footing. */
  block(x: number, z: number, top: number, t: number = T.BRICK) {
    const lv = this.lv;
    if (!lv.inside(x, top, z)) return;
    if (lv.get(x, top, z) === T.EMPTY || lv.get(x, top, z) === T.STONE || lv.get(x, top, z) === T.BRICK) lv.set(x, top, z, t);
    if (top + 1 < lv.h && lv.get(x, top + 1, z) === T.EMPTY) lv.set(x, top + 1, z, T.STONE);
  }

  pad(x0: number, z0: number, sx: number, sz: number, top: number) {
    for (let x = x0; x < x0 + sx; x++) for (let z = z0; z < z0 + sz; z++) this.block(x, z, top);
  }

  /** Straight walkway between two cells (inclusive), along x or z. */
  walk(x0: number, z0: number, x1: number, z1: number, top: number, t: number = T.BRICK) {
    const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0);
    for (let x = x0, z = z0; ; x += dx, z += dz) {
      this.block(x, z, top, t);
      if (x === x1 && z === z1) break;
    }
  }

  /** Ladder standing on the walkway at (x, lowTop, z), reaching up to stand-height on tier `highTop`. */
  ladder(x: number, z: number, highTop: number, lowTop: number) {
    for (let y = highTop; y < lowTop; y++) this.lv.set(x, y, z, T.LADDER);
  }

  /** Updraft in place of a ladder: the fan replaces the walkway block at the foot. */
  elevator(x: number, z: number, highTop: number, lowTop: number) {
    this.lv.set(x, lowTop, z, T.FAN, fanMeta(FAN_DIR.UP, lowTop - highTop + 1));
    if (lowTop + 1 < this.lv.h && this.lv.get(x, lowTop + 1, z) === T.EMPTY) this.lv.set(x, lowTop + 1, z, T.STONE);
  }

  /** Hand-over-hand bar at hand height above tier `top`. */
  bar(x0: number, z0: number, x1: number, z1: number, top: number, metal = false) {
    const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0);
    for (let x = x0, z = z0; ; x += dx, z += dz) {
      this.lv.set(x, top - 1, z, T.BAR, metal ? 1 : 0);
      if (x === x1 && z === z1) break;
    }
  }
}

export interface IsoFeatures {
  crumble: boolean;
  water: boolean;
  lava: boolean;
  jets: boolean;
  fans: boolean;
  ropes: number;
}

const TIERS = [8, 5, 2];

/** A free cell beside a junction (off the line of the walkway) to stand a lever on. */
function leverSpot(lv: Level, x: number, z: number, dx: number, dz: number, top: number): [number, number] | null {
  for (const s of [1, -1]) {
    const lx = x + dz * s, lz = z + dx * s;
    if (!lv.inside(lx, top, lz)) continue;
    if (lv.get(lx, top - 1, lz) === T.EMPTY && lv.get(lx, top, lz) === T.EMPTY && lv.get(lx, top + 1, lz) === T.EMPTY) return [lx, lz];
  }
  return null;
}

/** Build an iso walkway maze. Returns null if this attempt didn't work out. */
export function buildIsoMaze(rng: Rng, spec: { theme: Level['theme']; difficulty: number; seed: string }, f: IsoFeatures): Level | null {
  const diff = spec.difficulty;
  const N = 12 + Math.round(diff * 4);
  const lv = new Level(N, 10, N, 'iso', spec.theme);
  lv.seed = spec.seed;
  const b = new IsoBuilder(lv);

  // junctions on a lattice three cells apart, joined by two-cell walkways
  const pts: number[] = [];
  for (let p = 1; p <= N - 2; p += 3) pts.push(p);
  const K = pts.length;
  const id = (i: number, j: number) => i * K + j;
  const tier = new Int8Array(K * K).fill(-1);
  const edges: [number, number][] = [];

  // random spanning tree (DFS), then prune some leaves so it reads as a maze, not a grid
  const seen = new Uint8Array(K * K);
  const stack = [id(rng.int(0, K - 1), rng.int(0, K - 1))];
  seen[stack[0]] = 1;
  tier[stack[0]] = rng.pick([0, 1]);
  while (stack.length) {
    const c = stack[stack.length - 1];
    const ci = Math.floor(c / K), cj = c % K;
    const nbrs = rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).map(([di, dj]) => [ci + di, cj + dj]).filter(([i, j]) => i >= 0 && j >= 0 && i < K && j < K && !seen[id(i, j)]);
    if (!nbrs.length) {
      stack.pop();
      continue;
    }
    const [ni, nj] = nbrs[0];
    const n = id(ni, nj);
    seen[n] = 1;
    // mostly stay on the same tier; sometimes step up or down one
    const t = tier[c] + (rng.chance(0.35) ? rng.pick([-1, 1]) : 0);
    tier[n] = Math.max(0, Math.min(TIERS.length - 1, t));
    edges.push([c, n]);
    stack.push(n);
  }
  const degree = new Uint8Array(K * K);
  for (const [a, c] of edges) degree[a]++, degree[c]++;
  const removed = new Uint8Array(K * K);
  for (let n = 0; n < K * K; n++) if (degree[n] === 1 && rng.chance(0.15)) removed[n] = 1;
  const kept = edges.filter(([a, c]) => !removed[a] && !removed[c]);
  // a few extra links make loops, so there's always another way around a warden
  for (let i = 0; i < K; i++)
    for (let j = 0; j < K; j++)
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const a = id(i, j), c = id(i + di, j + dj);
        if (i + di >= K || j + dj >= K || removed[a] || removed[c]) continue;
        if (kept.some(([u, v]) => (u === a && v === c) || (u === c && v === a))) continue;
        if (Math.abs(tier[a] - tier[c]) <= 1 && rng.chance(0.3)) kept.push([a, c]);
      }
  if (kept.length < 5) return null;

  const pos = (n: number) => ({ x: pts[Math.floor(n / K)], z: pts[n % K], top: TIERS[tier[n]] });
  const nodes = new Set<number>();
  for (const [a, c] of kept) nodes.add(a), nodes.add(c);

  // junction pads; a few become plazas
  const plazas: number[] = [];
  for (const n of nodes) {
    const p = pos(n);
    if (rng.chance(0.18) && p.x + 1 < N - 1 && p.z + 1 < N - 1) {
      b.pad(p.x, p.z, 2, 2, p.top);
      plazas.push(n);
    } else b.block(p.x, p.z, p.top);
  }

  for (const [a, c] of kept) {
    let A = pos(a), C = pos(c);
    const dx = Math.sign(C.x - A.x), dz = Math.sign(C.z - A.z);
    if (A.top === C.top) {
      if (rng.chance(f.ropes * 0.45)) {
        // a hand-over-hand bar spanning the gap; it sticks out from both ends' walkways
        b.bar(A.x + dx, A.z + dz, C.x - dx, C.z - dz, A.top, f.lava);
      } else if (spec.difficulty > 0.15 && rng.chance(0.15) && leverSpot(lv, A.x, A.z, dx, dz, A.top)) {
        // a ghost bridge brought in by a lever beside the junction
        const ch = rng.int(0, 3);
        const [lx, lz] = leverSpot(lv, A.x, A.z, dx, dz, A.top)!;
        for (let x = A.x + dx, z = A.z + dz; x !== C.x || z !== C.z; x += dx, z += dz) lv.set(x, A.top, z, T.PHASE_OFF, ch);
        lv.set(lx, A.top - 1, lz, T.LEVER, ch);
        b.block(lx, lz, A.top, T.STONE);
      } else {
        const lava = f.lava && rng.chance(0.25);
        b.walk(A.x + dx, A.z + dz, C.x - dx, C.z - dz, A.top, f.crumble && rng.chance(0.15) ? T.CRUMBLE : T.BRICK);
        if (lava) {
          // a lava gap crossed on a short chain
          lv.set(A.x + dx, A.top, A.z + dz, T.LAVA);
          lv.set(A.x + dx, A.top - 1, A.z + dz, T.BAR, 1);
        } else if (f.jets && rng.chance(0.2)) lv.set(C.x - dx, C.top, C.z - dz, T.JET);
      }
    } else {
      // different tiers: walkway along the low side, then a ladder up against the high junction
      if (A.top < C.top) [A, C] = [C, A];
      const sx = Math.sign(C.x - A.x), sz = Math.sign(C.z - A.z);
      const foot = { x: C.x - sx, z: C.z - sz };
      for (let y = C.top - 1; y < A.top; y++) if (lv.get(foot.x, y, foot.z) !== T.EMPTY && lv.get(foot.x, y, foot.z) !== T.LADDER) return null;
      b.walk(A.x + sx, A.z + sz, foot.x, foot.z, A.top);
      if (f.fans && rng.chance(0.5)) b.elevator(foot.x, foot.z, C.top, A.top);
      else b.ladder(foot.x, foot.z, C.top, A.top);
    }
  }

  // hazards set into plazas
  for (const n of plazas) {
    const p = pos(n);
    if (f.water && rng.chance(0.6)) {
      // a pool needs a wall on every side, so grow the plaza to 3x3 around a water centre
      if (p.x + 2 < N && p.z + 2 < N) {
        b.pad(p.x, p.z, 3, 3, p.top);
        // ...real blocks all round: a ghost bridge running past would let it pour out while it's switched off
        const walled = [[0, 1], [2, 1], [1, 0], [1, 2]].every(([dx, dz]) => [T.BRICK, T.STONE].includes(lv.get(p.x + dx, p.top, p.z + dz) as 1 | 2));
        if (walled) lv.set(p.x + 1, p.top, p.z + 1, T.WATER);
      }
    }
  }

  // start on a junction on the lowest-but-one tier if possible
  const starts = [...nodes].map(pos).filter((p) => lv.get(p.x, p.top - 1, p.z) === T.EMPTY);
  if (!starts.length) return null;
  const s = rng.pick(starts);
  lv.player = { x: s.x, y: s.top - 1, z: s.z };
  return lv;
}

/** A cell standable from the top: open, with walkway (brick or stone) under it. */
function walkCell(lv: Level, x: number, y: number, z: number): boolean {
  if (!lv.inside(x, y, z) || lv.get(x, y, z) !== T.EMPTY) return false;
  const b = lv.get(x, y + 1, z);
  return b === T.BRICK || b === T.STONE;
}

export interface IsoPod {
  kind: 'hanging ladder' | 'double lid';
  gold: [number, number, number];
  /** Every cell the pod changed, with what was there before (so it can be taken back out). */
  undo: [number, number][];
}

/**
 * classic style puzzles cut into a finished walkway maze. Falling is the only one-way move in
 * iso, so each one leads down: dig through a walkway brick (one layer, or two with the staircase)
 * into a short ladder hanging in the air with gold on it, climb down and drop off the bottom onto
 * the walkway below. From that walkway the ladder is out of reach, so the gold needs the dig.
 */
export function addIsoPods(lv: Level, rng: Rng, want: number, allowDouble: boolean): IsoPod[] {
  const pods: IsoPod[] = [];
  const cands: { x: number; z: number; top: number; low: number; dx: number; dz: number; kind: IsoPod['kind']; link: [number, number][] }[] = [];
  /** Open cells for a new walkway block at top `low` (nothing in the way, footing free). */
  const clear = (x: number, z: number, low: number) => {
    if (!lv.inside(x, low, z) || lv.get(x, low - 1, z) !== T.EMPTY || lv.get(x, low, z) !== T.EMPTY) return false;
    const under = low + 1 < lv.h ? lv.get(x, low + 1, z) : T.STONE;
    return under === T.EMPTY || under === T.STONE;
  };
  /** Blocks from under the column out to a lower walkway at the same height (at most three). */
  const linkTo = (x: number, z: number, low: number): [number, number][] | null => {
    for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const path: [number, number][] = [[x, z]];
      for (let k = 1; k <= 4; k++) {
        const cx = x + ex * k, cz = z + ez * k;
        if (walkCell(lv, cx, low - 1, cz)) return path;
        if (!clear(cx, cz, low)) break;
        path.push([cx, cz]);
      }
    }
    return null;
  };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let z = 0; z < lv.d; z++)
    for (let x = 0; x < lv.w; x++)
      for (let top = 1; top < lv.h - 3; top++) {
        // a walkway brick on its stone footing, with open air under the footing
        if (lv.get(x, top, z) !== T.BRICK || lv.get(x, top - 1, z) !== T.EMPTY || lv.get(x, top + 1, z) !== T.STONE) continue;
        // the landing: a block we add under the column, beside a lower walkway so it joins on
        for (let low = top + 3; low < lv.h - 1; low++) {
          if (lv.get(x, low - 1, z) !== T.EMPTY) break;
          if (!clear(x, z, low)) continue;
          const link = linkTo(x, z, low);
          if (!link) continue;
          for (const [dx, dz] of dirs) {
            // you dig it from the walkway beside it
            if (!walkCell(lv, x - dx, top - 1, z - dz)) continue;
            cands.push({ x, z, top, low, dx, dz, kind: 'hanging ladder', link });
            // two layers deep: dig the brick beyond as well with the staircase (needs room for the drop)
            const bx = x - dx, bz = z - dz;
            if (allowDouble && low - top >= 5 && lv.get(bx, top, bz) === T.BRICK && walkCell(lv, bx - dx, top - 1, bz - dz) && lv.get(bx, top + 1, bz) !== T.EMPTY)
              cands.push({ x, z, top, low, dx, dz, kind: 'double lid', link });
          }
        }
      }
  const used = new Set<string>();
  for (const c of rng.shuffle(cands)) {
    if (pods.length >= want) break;
    const key = `${c.x},${c.z}`;
    if (used.has(key)) continue;
    const undo: [number, number][] = [];
    const set = (x: number, y: number, z: number, t: number) => {
      const i = lv.idx(x, y, z);
      undo.push([i, lv.tiles[i]]);
      lv.tiles[i] = t;
    };
    let gold: [number, number, number];
    // the landing block, joined onto a lower walkway nearby
    if (c.link.some(([lx, lz]) => !clear(lx, lz, c.low))) continue;
    for (const [lx, lz] of c.link) {
      set(lx, c.low, lz, T.BRICK);
      if (c.low + 1 < lv.h && lv.get(lx, c.low + 1, lz) === T.EMPTY) set(lx, c.low + 1, lz, T.STONE);
    }
    if (c.kind === 'hanging ladder') {
      // the footing becomes the top rung, with the gold on it
      for (let y = c.top + 1; y <= c.low - 2; y++) set(c.x, y, c.z, T.LADDER);
      gold = [c.x, c.top + 1, c.z];
    } else {
      // brick under the lid, then the gold, then the ladder
      set(c.x, c.top + 1, c.z, T.BRICK);
      for (let y = c.top + 3; y <= c.low - 2; y++) set(c.x, y, c.z, T.LADDER);
      gold = [c.x, c.top + 2, c.z];
    }
    // a stone column under the walkway you dig from, for the ladder to lean on (its top is covered, so it's not a ledge)
    const ladderTop = c.kind === 'hanging ladder' ? c.top + 1 : c.top + 3;
    for (let y = Math.max(ladderTop, c.top + 2); y <= c.low - 2; y++) if (lv.get(c.x - c.dx, y, c.z - c.dz) === T.EMPTY) set(c.x - c.dx, y, c.z - c.dz, T.STONE);
    lv.setGold(...gold, true);
    pods.push({ kind: c.kind, gold, undo });
    used.add(key);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) used.add(`${c.x + dx},${c.z + dz}`);
    for (const [lx, lz] of c.link) used.add(`${lx},${lz}`);
  }
  return pods;
}

/** Take a pod back out of the level. */
export function removeIsoPod(lv: Level, pod: IsoPod) {
  for (let k = pod.undo.length - 1; k >= 0; k--) lv.tiles[pod.undo[k][0]] = pod.undo[k][1];
  lv.setGold(...pod.gold, false);
}
