// Procedural level generation. Every level is built from a seed, then run through the solver,
// so a generated level is always beatable.

import { Rng } from '@games/engine';
import { Level, T, FAN_DIR, BOMB, ITEM, POWER, fanMeta, type Theme, type Mode, type WardenKind } from './level';
import { S, support, isSolid, isPassable, lateralDirs } from './rules';
import { buildGraph, reach, reachBack, solve, solverWorld, puzzleStats, withReachableTriggersFired } from './solver';
import { autoplay } from './bot';
import { buildIsoMaze, addIsoPods, removeIsoPod } from './isoBuild';
import { buildRoomLevel, exitSpot } from './rooms';

export interface LevelSpec {
  theme: Theme;
  mode: Mode;
  difficulty: number; // 0..1
  seed: string;
  /** How strongly the world's element shows up (0 = not at all, 1 = full). Default 1. */
  hazard?: number;
  /** How much undiggable stone to use (0 = everything is brick). Default 1. */
  stone?: number;
}

interface Features {
  crumble: boolean;
  trap: boolean;
  vaults: boolean;
  water: boolean;
  lava: boolean;
  jets: boolean;
  wood: boolean;
  fans: boolean;
  ropes: number; // chance of rope bridges
}

function features(spec: LevelSpec, rng: Rng): Features {
  const f: Features = { crumble: false, trap: false, vaults: false, water: false, lava: false, jets: false, wood: false, fans: false, ropes: 0.5 };
  const hz = spec.hazard ?? 1;
  // each hazard switches on once the world's element is strong enough
  switch (spec.theme) {
    case 'jungle': f.crumble = hz > 0.1; f.trap = hz > 0.4; f.vaults = hz > 0.3; f.ropes = 0.7; break;
    case 'temple': f.water = hz > 0; f.vaults = hz > 0.5; break;
    case 'foundry': f.lava = hz > 0; f.jets = hz > 0.3; f.wood = hz > 0.55; break;
    case 'frost': f.fans = hz > 0; f.trap = hz > 0.6; break;
  }
  // later levels borrow a hazard from another element
  if (spec.difficulty > 0.5 && rng.chance(0.6)) {
    const extra = rng.pick(['water', 'lava', 'fans', 'crumble', 'jets'] as const);
    f[extra] = true;
  }
  return f;
}

export function generate(spec: LevelSpec): Level {
  const rng = new Rng(spec.seed);
  for (let attempt = 0; attempt < 80; attempt++) {
    // side levels are built from puzzle rooms; the old open-floor builder is the backstop
    const lv = spec.mode === 'iso' ? buildIso(rng, spec) : attempt < 60 ? buildRooms(rng, spec) : buildSide(rng, spec);
    // final proof: the autoplay bot has to actually finish it in the real simulation
    if (lv && autoplay(lv, { maxTime: 240 }).ok) {
      lv.name = `${spec.theme} ${spec.seed}`;
      return lv;
    }
  }
  return fallback(spec);
}

// ---------------------------------------------------------------------------------------------
// Side view

/** How much thinking a side level should ask for at a difficulty (see puzzleStats). */
export function puzzleTarget(difficulty: number): number {
  return 1 + difficulty * 4;
}

function buildRooms(rng: Rng, spec: LevelSpec): Level | null {
  const f = features(spec, rng);
  const built = buildRoomLevel(rng, spec.theme, spec.difficulty, { crumble: f.crumble, trap: f.trap, lava: f.lava, water: f.water, fans: f.fans });
  if (!built) return null;
  const lv = built.level;
  lv.seed = spec.seed;
  if (!placeItems(lv, rng, spec, [], true)) return null;
  return puzzleStats(lv).score >= puzzleTarget(spec.difficulty) ? lv : null;
}

function buildSide(rng: Rng, spec: LevelSpec): Level | null {
  const W = 28, H = 16;
  const diff = spec.difficulty;
  const f = features(spec, rng);
  const lv = new Level(W, H, 1, 'side', spec.theme);
  lv.seed = spec.seed;
  const reserved = new Uint8Array(W); // columns used by pools/vaults (keep ladders out)
  const stone = spec.stone ?? 1;
  const hz = spec.hazard ?? 1;

  for (let x = 0; x < W; x++) lv.set(x, H - 1, 0, rng.chance(0.6 * stone) ? T.STONE : T.BRICK);

  // floors from the bottom up
  const floors = [H - 1];
  for (let y = H - 1; ; ) {
    y -= rng.int(3, f.water || f.lava || f.vaults ? 5 : 4);
    if (y < 2) break;
    floors.push(y);
  }
  if (floors.length < 3) return null;

  for (let k = 1; k < floors.length; k++) {
    const fy = floors[k];
    let x = 0;
    let stoneRun = 0;
    while (x < W) {
      if (x > 0 && rng.chance(0.3)) {
        x += rng.int(1, 3);
        continue;
      }
      const seg = rng.int(3, 9);
      const base = f.wood && rng.chance(0.25) ? T.WOOD : T.BRICK;
      for (let i = 0; i < seg && x + i < W; i++) {
        let t: number = base;
        if (base === T.BRICK) {
          if (stoneRun > 0) {
            t = T.STONE;
            stoneRun--;
          } else if (rng.chance(0.08 * stone)) stoneRun = rng.int(1, 3);
          if (f.crumble && rng.chance((0.03 + 0.06 * diff) * hz)) t = T.CRUMBLE;
          else if (f.trap && rng.chance(0.035 * hz)) t = T.TRAP;
        }
        lv.set(x + i, fy, 0, t);
      }
      x += seg;
    }
  }

  // pools of water or lava sunk into floors
  for (let k = 0; k < floors.length; k++) {
    const fy = floors[k];
    const liquids: number[] = [];
    if (f.water && rng.chance(0.3 + 0.4 * hz)) liquids.push(T.WATER);
    if (f.lava && rng.chance(0.25 + 0.4 * hz)) liquids.push(T.LAVA);
    for (const liquid of liquids) {
      const space = k === 0 ? 0 : floors[k - 1] - fy - 1;
      const len = rng.int(2, liquid === T.LAVA ? 3 : 5);
      let dd = k === 0 ? 0 : Math.min(rng.int(0, 2), space - 2);
      if (liquid === T.LAVA) dd = Math.min(dd, 0);
      if (dd < 0) continue;
      const a = findSolidRun(lv, fy, len + 2, rng, reserved);
      if (a < 0) continue;
      const x0 = a + 1;
      let ok = true;
      if (k > 0) {
        for (let y = fy + 1; y <= fy + dd + 1; y++) for (let x = x0 - 1; x <= x0 + len; x++) if (lv.get(x, y, 0) !== T.EMPTY) ok = false;
      }
      if (!ok) continue;
      for (let x = x0; x < x0 + len; x++) for (let y = fy; y <= fy + dd; y++) lv.set(x, y, 0, liquid);
      if (k > 0) {
        for (let y = fy + 1; y <= fy + dd; y++) {
          lv.set(x0 - 1, y, 0, T.STONE);
          lv.set(x0 + len, y, 0, T.STONE);
        }
        for (let x = x0 - 1; x <= x0 + len; x++) lv.set(x, fy + dd + 1, 0, T.STONE);
      }
      for (let x = x0 - 1; x <= x0 + len; x++) reserved[x] = 1;
      if (liquid === T.LAVA && rng.chance(0.8)) for (let x = x0; x < x0 + len; x++) lv.set(x, fy - 1, 0, T.BAR, 1);
    }
  }

  // vaults: brick boxes holding gold, reached by digging
  const vaultCells: number[] = [];
  if (f.vaults && diff > 0.2) {
    const tries = rng.int(1, 2);
    for (let v = 0; v < tries; v++) {
      const k = rng.int(1, floors.length - 1);
      const fy = floors[k];
      const above = k + 1 < floors.length ? floors[k + 1] : -1;
      if (fy - above < 5) continue;
      const wv = rng.int(2, 3);
      const a = findSolidRun(lv, fy, wv + 2, rng, reserved);
      if (a < 0) continue;
      let ok = true;
      for (let y = fy - 3; y <= fy - 1; y++) for (let x = a; x < a + wv + 2; x++) if (lv.get(x, y, 0) !== T.EMPTY) ok = false;
      if (!ok) continue;
      for (let x = a; x < a + wv + 2; x++) {
        lv.set(x, fy - 2, 0, T.BRICK);
        reserved[x] = 1;
      }
      lv.set(a, fy - 1, 0, T.BRICK);
      lv.set(a + wv + 1, fy - 1, 0, T.BRICK);
      for (let x = a + 1; x <= a + wv; x++) vaultCells.push(lv.idx(x, fy - 1, 0));
    }
  }

  // ladders (or wind elevators) between each pair of floors
  for (let k = 0; k + 1 < floors.length; k++) {
    const lower = floors[k], upper = floors[k + 1];
    const cands: number[] = [];
    for (let x = 0; x < W; x++) {
      if (reserved[x]) continue;
      if (!isSolid(lv.get(x, lower, 0)) || lv.get(x, lower, 0) === T.CRUMBLE) continue;
      const sideL = lv.get(x - 1, upper, 0), sideR = lv.get(x + 1, upper, 0);
      if (!(x > 0 && isSolid(sideL)) && !(x < W - 1 && isSolid(sideR))) continue;
      let clear = true;
      for (let y = upper - 1; y < lower; y++) if (y !== upper && lv.get(x, y, 0) !== T.EMPTY) clear = false;
      if (lv.get(x, upper, 0) === T.WATER || lv.get(x, upper, 0) === T.LAVA) clear = false;
      if (clear) cands.push(x);
    }
    rng.shuffle(cands);
    const want = rng.int(1, diff > 0.6 ? 2 : 3);
    const used: number[] = [];
    for (const x of cands) {
      if (used.length >= want) break;
      if (used.some((u) => Math.abs(u - x) < 4)) continue;
      used.push(x);
      if (f.fans && rng.chance(0.2 + 0.35 * hz)) {
        lv.set(x, lower, 0, T.FAN, fanMeta(FAN_DIR.UP, lower - upper + 1));
        lv.set(x, upper, 0, T.EMPTY);
      } else {
        for (let y = upper; y < lower; y++) lv.set(x, y, 0, T.LADDER);
      }
    }
    if (!used.length) return null;
  }

  // bars across floor gaps
  for (let k = 1; k < floors.length; k++) {
    const fy = floors[k];
    let x = 0;
    while (x < W) {
      if (lv.get(x, fy, 0) !== T.EMPTY) {
        x++;
        continue;
      }
      let e = x;
      while (e < W && lv.get(e, fy, 0) === T.EMPTY) e++;
      const bounded = x > 0 && e < W && isSolid(lv.get(x - 1, fy, 0)) && isSolid(lv.get(e, fy, 0));
      if (bounded && rng.chance(f.ropes)) {
        for (let i = x; i < e; i++) if (lv.get(i, fy - 1, 0) === T.EMPTY) lv.set(i, fy - 1, 0, T.BAR, f.lava ? 1 : 0);
      } else if (bounded && diff > 0.15 && e - x >= 2 && rng.chance(0.25)) leverBridge(lv, x, e - 1, fy, rng.int(0, 3));
      x = e;
    }
  }

  // flame jets set into floors
  if (f.jets) {
    for (const fy of floors) {
      for (let n = rng.int(0, 2); n > 0; n--) {
        const x = rng.int(1, W - 2);
        if (lv.get(x, fy, 0) === T.BRICK && lv.get(x, fy - 1, 0) === T.EMPTY && lv.get(x, fy - 2, 0) === T.EMPTY) lv.set(x, fy, 0, T.JET);
      }
    }
  }

  // side fans blowing along a corridor
  if (f.fans) {
    for (let k = 0; k < floors.length; k++) {
      if (!rng.chance(0.4 * hz)) continue;
      const y = floors[k] - 1;
      const left = rng.chance(0.5);
      const x = left ? 0 : W - 1;
      if (lv.get(x, y, 0) === T.EMPTY && isSolid(lv.get(x, y + 1, 0)))
        lv.set(x, y, 0, T.FAN, fanMeta(left ? FAN_DIR.RIGHT : FAN_DIR.LEFT, 6));
    }
  }

  // runner starts on the ground
  const starts: number[] = [];
  for (let x = 0; x < W; x++) {
    const y = H - 2;
    if (lv.get(x, y, 0) === T.EMPTY && lv.get(x, H - 1, 0) !== T.LAVA && isSolid(lv.get(x, H - 1, 0))) starts.push(x);
  }
  if (!starts.length) return null;
  const sx = rng.pick(starts);
  lv.player = { x: sx, y: H - 2, z: 0 };

  return placeItems(lv, rng, spec, vaultCells) ? lv : null;
}

/** classic style: fill a floor gap with ghost blocks and put a lever beside it that brings them in. */
function leverBridge(lv: Level, a: number, b: number, fy: number, channel: number) {
  // the lever stands on the floor two cells back from the gap, facing the cell you'd pull it from
  for (const side of [-1, 1]) {
    const lx = side < 0 ? a - 2 : b + 2, sx = side < 0 ? a - 1 : b + 1;
    if (!isSolid(lv.get(lx, fy, 0)) || !isSolid(lv.get(sx, fy, 0))) continue;
    if (lv.get(lx, fy - 1, 0) !== T.EMPTY || lv.get(sx, fy - 1, 0) !== T.EMPTY) continue;
    for (let x = a; x <= b; x++) lv.set(x, fy, 0, T.PHASE_OFF, channel);
    lv.set(lx, fy - 1, 0, T.LEVER, channel);
    return;
  }
}

function findSolidRun(lv: Level, y: number, len: number, rng: Rng, reserved: Uint8Array): number {
  const start = rng.int(0, lv.w - 1);
  for (let k = 0; k < lv.w; k++) {
    const a = (start + k) % lv.w;
    if (a + len > lv.w) continue;
    let ok = true;
    for (let x = a; x < a + len; x++) {
      const t = lv.get(x, y, 0);
      if ((t !== T.BRICK && t !== T.STONE) || reserved[x]) ok = false;
    }
    if (ok) return a;
  }
  return -1;
}

// ---------------------------------------------------------------------------------------------
// Isometric: classic style walkway mazes (see isoBuild.ts)

function buildIso(rng: Rng, spec: LevelSpec): Level | null {
  const f = features(spec, rng);
  const lv = buildIsoMaze(rng, spec, { crumble: f.crumble, water: f.water, lava: f.lava, jets: f.jets, fans: f.fans, ropes: f.ropes });
  if (!lv) return null;
  // dig puzzles cut into the maze; keep only the ones whose gold really needs the dig and can be reached
  // none on the very first levels, then one, building to three on the hardest
  const d = spec.difficulty;
  const pods = addIsoPods(lv, rng, d < 0.12 ? 0 : d < 0.4 ? 1 : 1 + Math.round((d - 0.4) * 3.5), d > 0.35);
  if (pods.length) {
    const start = lv.idx(lv.player.x, lv.player.y, lv.player.z);
    const walk = reach(buildGraph(lv, false), start);
    const all = reach(buildGraph(withReachableTriggersFired(lv) ?? lv, true), start);
    for (const pod of pods) {
      const i = lv.idx(...pod.gold);
      if (walk[i] || !all[i]) removeIsoPod(lv, pod);
    }
  }
  if (!placeItems(lv, rng, spec, [])) return null;
  return puzzleStats(lv).score >= isoPuzzleTarget(spec.difficulty) ? lv : null;
}

/** How much thinking an iso level should ask for at a difficulty (see puzzleStats). */
export function isoPuzzleTarget(difficulty: number): number {
  // whole pieces of gold behind a dig: none on the first levels, then one, then two on the hardest
  return difficulty < 0.15 ? 0 : difficulty < 0.6 ? 1 : 2;
}

// ---------------------------------------------------------------------------------------------
// Gold, exit and wardens — placed only where the runner can go and come back from

/** `fixedGold`: the level already has its gold (puzzle rooms); just add the exit, wardens and extras. */
function placeItems(lv: Level, rng: Rng, spec: LevelSpec, preferred: number[], fixedGold = false): boolean {
  const diff = spec.difficulty;
  const { w, h } = lv;
  const p = lv.player;
  const startIdx = lv.idx(p.x, p.y, p.z);
  const g = buildGraph(lv, true);
  const fwd = reach(g, startIdx);
  const back = reachBack(g, startIdx);
  const world = solverWorld(lv);
  const coords = (i: number) => ({ x: i % w, y: Math.floor(i / w) % h, z: Math.floor(i / (w * h)) });

  const spots: number[] = [];
  for (let i = 0; i < g.n; i++) {
    if (!fwd[i] || !back[i] || i === startIdx) continue;
    const c = coords(i);
    const t = lv.tiles[i];
    if (t !== T.EMPTY && t !== T.BAR && t !== T.WATER) continue;
    if (world.wind(c.x, c.y, c.z) >= 0) continue;
    if (support(world, c.x, c.y, c.z) === S.FALL) continue;
    spots.push(i);
  }
  if (!fixedGold && spots.length < (lv.mode === 'iso' ? 18 : 30)) return false;

  // cells only reachable by digging make the best gold spots on harder levels
  let digOnly = new Set<number>();
  if (diff > 0.3 && !fixedGold) {
    const g2 = buildGraph(lv, false);
    const f2 = reach(g2, startIdx);
    const b2 = reachBack(g2, startIdx);
    digOnly = new Set(spots.filter((i) => !(f2[i] && b2[i])));
  }

  const dist = (a: number, b: number) => {
    const A = coords(a), B = coords(b);
    return Math.abs(A.x - B.x) + Math.abs(A.y - B.y) + Math.abs(A.z - B.z);
  };
  const goldWant = (lv.mode === 'iso' ? 4 + Math.round(diff * 7) : 4 + Math.round(diff * 10)) + rng.int(0, 2);
  const spotSet = new Set(spots);
  const ordered = [
    ...rng.shuffle(preferred.filter((i) => spotSet.has(i))),
    ...rng.shuffle([...digOnly]).slice(0, 2 + Math.round(diff * 2)),
    ...rng.shuffle(spots.filter((i) => lv.tiles[i] === T.WATER)).slice(0, 2),
    ...rng.shuffle([...spots]),
  ];
  const gold: number[] = [];
  let exit: number;
  if (fixedGold) {
    for (let i = 0; i < g.n; i++) if (lv.gold[i]) gold.push(i);
    exit = exitSpot(lv, rng);
    if (exit < 0) return false;
  } else {
    for (let i = 0; i < g.n; i++) if (lv.gold[i]) gold.push(i);
    for (const i of ordered) {
      if (gold.length >= goldWant) break;
      if (gold.includes(i) || dist(i, startIdx) < 4) continue;
      if (gold.some((j) => dist(i, j) < 3)) continue;
      gold.push(i);
    }
    if (gold.length < 4) return false;
    for (const i of gold) lv.gold[i] = 1;

    // exit: high up and far from the start
    const exitCands = spots
      .filter((i) => lv.tiles[i] === T.EMPTY && !lv.gold[i] && support(world, coords(i).x, coords(i).y, coords(i).z) === S.STAND)
      .filter((i) => dist(i, startIdx) >= 6);
    if (!exitCands.length) return false;
    exitCands.sort((a, b) => coords(a).y - coords(b).y || dist(b, startIdx) - dist(a, startIdx));
    const top = exitCands.filter((i) => coords(i).y === coords(exitCands[0]).y);
    exit = rng.pick(top.slice(0, 6));
  }
  lv.tiles[exit] = T.EXIT;

  // wardens: away from the runner
  // ramps smoothly from 1 to 3 wardens: the fractional part is a chance of one more
  // puzzle rooms are tight, so a warden in them counts for more
  const expected = fixedGold ? 0.5 + diff * 1.3 : 1 + diff * 1.7;
  const wardenWant = Math.min(3, Math.floor(expected) + (rng.chance(expected % 1) ? 1 : 0));
  // wardens start a good walk away (not just a short straight line) and never on the runner's floor
  const steps = new Int16Array(g.n).fill(-1);
  const bq = [startIdx];
  steps[startIdx] = 0;
  for (let qi = 0; qi < bq.length; qi++) {
    const c = bq[qi];
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const j = g.edges[k];
      if (steps[j] >= 0) continue;
      steps[j] = steps[c] + 1;
      bq.push(j);
    }
  }
  // blue and purple wardens walk a track, so they need some walkway to pace; otherwise make it a hunter
  const room = (i: number) => {
    const c = coords(i);
    let best = 1;
    for (const [dx, dz] of lv.mode === 'iso' ? [[1, 0], [0, 1]] : [[1, 0]]) {
      let n = 1;
      for (const sgn of [1, -1])
        for (let k = 1; k < 8; k++) {
          const x = c.x + dx * k * sgn, z = c.z + dz * k * sgn;
          if (!lv.inside(x, c.y, z) || !isPassable(world.tile(x, c.y, z)) || support(world, x, c.y, z) !== S.STAND) break;
          n++;
        }
      best = Math.max(best, n);
    }
    return best;
  };
  const minSteps = lv.mode === 'iso' ? 10 : 14;
  const wardenCands = rng.shuffle(
    spots.filter(
      // every warden needs a few cells of walkway, or it has nowhere to pace when it can't see you
      (i) => lv.tiles[i] === T.EMPTY && !lv.gold[i] && i !== exit && coords(i).y !== p.y && steps[i] >= minSteps && dist(i, startIdx) >= (lv.mode === 'iso' ? 7 : 10) && room(i) >= 3,
    ),
  );
  wardenCands.sort((a, b) => coords(a).y - coords(b).y);
  const wardens: number[] = [];
  for (const i of wardenCands) {
    if (wardens.length >= wardenWant) break;
    if (wardens.some((j) => dist(i, j) < 3)) continue;
    wardens.push(i);
  }
  // easy levels get mostly blind patrollers; hard ones mostly hunters
  const pChase = 0.1 + 0.6 * diff, pPatrol = 0.6 * (1 - diff);
  lv.wardens = wardens.map((i) => {
    const r = rng.next();
    let kind: WardenKind = r < pChase ? 'chaser' : r < pChase + pPatrol ? 'patrol' : 'wanderer';
    if (kind !== 'chaser' && room(i) < 4) kind = 'chaser';
    return { ...coords(i), kind };
  });

  // Device extras: optional bombs and powder kegs to play with, and the odd alcove
  const taken = new Set([...gold, exit, ...wardens, startIdx]);
  const free = rng.shuffle(spots.filter((i) => !taken.has(i) && lv.tiles[i] === T.EMPTY && support(world, coords(i).x, coords(i).y, coords(i).z) === S.STAND));
  if (diff > 0.15 && rng.chance(0.25 + 0.25 * diff)) {
    const types = lv.mode === 'iso' ? [BOMB.X, BOMB.Y, BOMB.Z, BOMB.CROSS, ...(diff > 0.6 ? [BOMB.STAR, BOMB.BURST] : [])] : [BOMB.X, BOMB.Y, BOMB.CROSS, ...(diff > 0.6 ? [BOMB.BURST] : [])];
    for (let n = rng.int(1, 2); n > 0 && free.length; n--) lv.items[free.pop()!] = rng.pick(types) | (rng.chance(0.2) ? ITEM.PACK : 0);
    if (rng.chance(0.15) && free.length) lv.items[free.pop()!] = ITEM.POWDER_KEG;
  }
  if (diff > 0.12 && rng.chance(0.12 + 0.15 * diff) && free.length) {
    // one power-up to play with (plungers only make sense alongside bombs)
    const hasBombs = lv.items.some((c) => c > 0 && c < ITEM.POWDER_KEG);
    const kinds = [POWER.GHOSTLIGHT, POWER.BOULDER, POWER.MASK, POWER.BRICKSKIN, POWER.TREAD_MINE, POWER.FOOLS_GOLD, ...(hasBombs ? [POWER.PLUNGER] : [])];
    lv.items[free.pop()!] = rng.chance(0.1) ? POWER.LIFE : rng.pick(kinds);
  }
  if (rng.chance(0.15 + 0.2 * diff)) {
    // an alcove reads best tucked against a wall
    const nook = free.find((i) => {
      const c = coords(i);
      return lateralDirs(lv.mode).some(([dx, dz]) => isSolid(lv.get(c.x + dx, c.y, c.z + dz)));
    });
    if (nook !== undefined) lv.tiles[nook] = T.HIDE;
  }

  return solve(lv).ok;
}

// ---------------------------------------------------------------------------------------------

function fallback(spec: LevelSpec): Level {
  const lv = new Level(28, 16, 1, 'side', spec.theme);
  for (let x = 0; x < 28; x++) {
    lv.set(x, 15, 0, T.STONE);
    lv.set(x, 10, 0, x > 3 ? T.BRICK : T.EMPTY);
  }
  for (let y = 10; y < 15; y++) lv.set(2, y, 0, T.LADDER);
  lv.set(2, 10, 0, T.LADDER);
  [6, 12, 18, 24].forEach((x) => lv.setGold(x, 14, 0, true));
  [8, 16, 22].forEach((x) => lv.setGold(x, 9, 0, true));
  lv.set(26, 9, 0, T.EXIT);
  lv.player = { x: 1, y: 14, z: 0 };
  lv.wardens = [{ x: 20, y: 9, z: 0 }];
  lv.seed = spec.seed;
  lv.name = 'Fallback';
  return lv;
}
