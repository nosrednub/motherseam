// Movement rules shared by the simulation, the warden AI, and the level solver,
// so "what the solver thinks is possible" matches what the game actually allows.

import { T, type Tile, type Mode, DIR_VEC, fanDir, fanLen } from './level';

/** Pseudo-tile used by the solver for cells it can't rely on (crumbling or flammable). */
export const UNSAFE = 99;

export const S = { FALL: 0, STAND: 1, LADDER: 2, BAR: 3, WATER: 4, SURFACE: 5, WIND: 6 } as const;
export type Support = number;

export interface World {
  mode: Mode;
  w: number;
  h: number;
  d: number;
  tile(x: number, y: number, z: number): Tile;
  /** Wind direction blowing through this cell (FAN_DIR), or -1. */
  wind(x: number, y: number, z: number): number;
  /** Something (e.g. a warden) the actor can stand on at this cell. */
  standOn?(x: number, y: number, z: number): boolean;
}

export function isSolid(t: Tile): boolean {
  return (
    t === T.BRICK || t === T.STONE || t === T.WOOD || t === T.CRUMBLE || t === T.FAN || t === T.JET ||
    t === T.PHASE_ON || t === T.LEVER || t === T.SWITCH || t === T.PLATE || t === T.TRIPWIRE || t === T.SECRET
  );
}

export function isPassable(t: Tile): boolean {
  return !isSolid(t) && t !== UNSAFE;
}

/** Iso levels float in the sky: falling off the bottom is death. Side levels have a solid floor. */
export function voidBelow(w: World, y: number): boolean {
  return w.mode === 'iso' && y >= w.h - 1;
}

export function support(w: World, x: number, y: number, z: number): Support {
  const t = w.tile(x, y, z);
  if (t === T.WATER) return S.WATER;
  if (t === T.LADDER) return S.LADDER;
  if (t === T.BAR) return S.BAR;
  // an updraft carries you even when standing on the fan itself
  if (w.wind(x, y, z) === 2) return S.WIND;
  if (!voidBelow(w, y)) {
    const b = w.tile(x, y + 1, z);
    if (isSolid(b) || b === T.LADDER) return S.STAND;
    if (b === T.WATER) return S.SURFACE;
    if (w.standOn?.(x, y + 1, z)) return S.STAND;
  }
  return S.FALL;
}

/** Is there a drop on both axes here, i.e. is this a corner you're allowed to fall off (iso)? */
export function onCorner(w: World, x: number, y: number, z: number): boolean {
  const drop = (dx: number, dz: number) => {
    const nx = x + dx, nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= w.w || nz >= w.d) return false;
    return isPassable(w.tile(nx, y, nz)) && support(w, nx, y, nz) === S.FALL;
  };
  return (drop(-1, 0) || drop(1, 0)) && (drop(0, -1) || drop(0, 1));
}

/** Does the bar at this cell run sideways to someone arriving in direction (dx,dz)? */
function barRunsAcross(w: World, x: number, y: number, z: number, dx: number, dz: number): boolean {
  const across = w.tile(x + dz, y, z + dx) === T.BAR || w.tile(x - dz, y, z - dx) === T.BAR;
  const along = w.tile(x + dx, y, z + dz) === T.BAR;
  return across && !along;
}

/** Would an actor at this cell fall all the way out of the world? */
export function fallsToVoid(w: World, x: number, y: number, z: number): boolean {
  for (let yy = y; yy < w.h; yy++) {
    if (support(w, x, yy, z) !== S.FALL) return false;
    if (yy === w.h - 1) return true;
  }
  return false;
}

export function lateralDirs(mode: Mode): ReadonlyArray<readonly [number, number]> {
  return mode === 'iso'
    ? [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]
    : [
        [-1, 0],
        [1, 0],
      ];
}

/** Is moving one cell by (dx,dy,dz) allowed from a cell with support state s? Ignores hazards. */
export function legalMove(w: World, s: Support, x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean {
  const nx = x + dx, ny = y + dy, nz = z + dz;
  if (nx < 0 || ny < 0 || nz < 0 || nx >= w.w || nz >= w.d) return false;
  if (ny >= w.h) return false;
  const target = w.tile(nx, ny, nz);
  if (!isPassable(target)) return false;
  if (s === S.FALL) return dx === 0 && dz === 0 && dy === 1;
  // never step or drop into a fall that ends in the void below a floating island
  if (w.mode === 'iso' && dy >= 0 && fallsToVoid(w, nx, ny, nz)) return false;
  if (dy === 0) {
    if (w.mode === 'iso') {
      // iso: hand-over-hand bars can't be grabbed from the side, only at an end or by falling on them
      if (target === T.BAR && s !== S.BAR && barRunsAcross(w, nx, ny, nz, dx, dz)) return false;
      // ...and you can only fall off a corner; an edge holds you with a force field. Dug holes are always fair game.
      if (s === S.STAND && support(w, nx, ny, nz) === S.FALL && w.tile(nx, ny + 1, nz) !== T.HOLE && !onCorner(w, x, y, z)) return false;
    }
    return true;
  }
  if (dy < 0) return s === S.LADDER || s === S.WATER || s === S.WIND;
  // down
  return s === S.LADDER || s === S.BAR || s === S.WATER || s === S.SURFACE || s === S.WIND || target === T.LADDER;
}

/**
 * Enumerate every cell reachable in one step (no digging).
 * `blocked` marks cells that are deadly or otherwise off-limits.
 */
export function forEachMove(
  w: World,
  x: number,
  y: number,
  z: number,
  blocked: (x: number, y: number, z: number) => boolean,
  cb: (x: number, y: number, z: number) => void,
) {
  const s = support(w, x, y, z);
  if (s === S.FALL) {
    if (y + 1 < w.h && isPassable(w.tile(x, y + 1, z)) && !blocked(x, y + 1, z)) cb(x, y + 1, z);
    return;
  }
  for (const [dx, dz] of lateralDirs(w.mode)) {
    if (legalMove(w, s, x, y, z, dx, 0, dz) && !blocked(x + dx, y, z + dz)) cb(x + dx, y, z + dz);
  }
  if (legalMove(w, s, x, y, z, 0, -1, 0) && !blocked(x, y - 1, z)) cb(x, y - 1, z);
  if (legalMove(w, s, x, y, z, 0, 1, 0) && !blocked(x, y + 1, z)) cb(x, y + 1, z);
}

/** Fill `out` with the wind direction for every cell (-1 = calm). */
export function computeWind(
  w: number,
  h: number,
  d: number,
  tile: (x: number, y: number, z: number) => Tile,
  meta: (x: number, y: number, z: number) => number,
  out: Int8Array,
) {
  out.fill(-1);
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (tile(x, y, z) !== T.FAN) continue;
        const m = meta(x, y, z);
        const dir = fanDir(m);
        const [dx, dy, dz] = DIR_VEC[dir] ?? [0, -1, 0];
        let cx = x, cy = y, cz = z;
        for (let i = 0; i < fanLen(m); i++) {
          cx += dx; cy += dy; cz += dz;
          if (cx < 0 || cy < 0 || cz < 0 || cx >= w || cy >= h || cz >= d) break;
          if (!isPassable(tile(cx, cy, cz))) break;
          out[(cz * h + cy) * w + cx] = dir;
        }
      }
}

export function isFlammable(t: Tile, meta: number): boolean {
  return t === T.WOOD || (t === T.BAR && meta === 0);
}

/** Direction from a ladder (that we're on, or standing on top of) toward the wall/ledge it leans on. */
export function ladderWall(w: World, x: number, y: number, z: number): [number, number] | null {
  let ly = y;
  if (w.tile(x, y, z) !== T.LADDER) {
    if (w.tile(x, y + 1, z) !== T.LADDER) return null;
    ly = y + 1;
  }
  let top = ly;
  while (w.tile(x, top - 1, z) === T.LADDER) top--;
  let bottom = ly;
  while (w.tile(x, bottom + 1, z) === T.LADDER) bottom++;
  const dirs: [number, number][] = [[0, -1], [-1, 0], [1, 0], [0, 1]];
  const inside = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < w.w && cz < w.d;
  // the ledge you step onto at the top wins
  for (const [dx, dz] of dirs) {
    if (!inside(x + dx, z + dz) || top - 1 < 0 || !isPassable(w.tile(x + dx, top - 1, z + dz))) continue;
    if (isSolid(w.tile(x + dx, top, z + dz))) return [dx, dz];
  }
  // otherwise the side with the most solid backing along the ladder
  let best: [number, number] = [0, -1], most = 0;
  for (const [dx, dz] of dirs) {
    let n = 0;
    for (let yy = top; yy <= bottom; yy++) if (inside(x + dx, z + dz) && isSolid(w.tile(x + dx, yy, z + dz))) n++;
    if (n > most) [best, most] = [[dx, dz], n];
  }
  return best;
}

/**
 * Iso ladder controls: pushing toward the ladder's wall climbs, pushing away climbs down unless
 * there's floor that way. A sideways step those keys can never produce is "shadowed".
 */
export function ladderShadowed(w: World, s: Support, x: number, y: number, z: number, dx: number, dz: number): boolean {
  if (w.mode !== 'iso') return false;
  const wall = ladderWall(w, x, y, z);
  if (!wall) return false;
  if (dx === wall[0] && dz === wall[1]) return legalMove(w, s, x, y, z, 0, -1, 0);
  if (dx === -wall[0] && dz === -wall[1]) return support(w, x + dx, y, z + dz) === S.FALL && legalMove(w, s, x, y, z, 0, 1, 0);
  return false;
}
