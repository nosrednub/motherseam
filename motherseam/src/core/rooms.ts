// Puzzle-room levels for the side view. A level is a 4 x 3 grid of small hand-designed rooms
// joined by ladder shafts, in the spirit of the 80s originals: most of the gold sits
// behind a trick (a brick lid to dig through from the right ledge, a sealed box you dig into and
// then out of, a cellar under the floor above, a ledge you can only reach by letting go of a rope).
// The solver then proves each trick really is needed - no walking around it.

import { Rng } from '@games/engine';
import { Level, levelFromRows, type Theme } from './level';
import { S, support, isPassable } from './rules';
import { buildGraph, reach, withReachableTriggersFired } from './solver';

/** Each room is 6 cells wide and 5 tall: four rows of space, then its floor (the ceiling of the room below). */
const RW = 6;
const RH = 5;
const BANDS = 3;
const ROOM_X = [0, 7, 14, 21];
/** Shafts between rooms (and at the right edge) carry the ladders between bands. */
const GUTTERS = [6, 13, 20, 27];
export const ROOMS_W = 28;
export const ROOMS_H = BANDS * RH + 1;

export interface Room {
  name: string;
  /** Top to bottom; '$' gold, '?' gold on some levels, '&' gold hanging on a chain. Everything else as in levelFromRows. */
  rows: string[];
  /** 'dig': none of this room's gold can be reached without digging; 'lever': not without pulling its lever. */
  trick: 'dig' | 'lever' | 'none';
  /** Lowest difficulty it shows up at. */
  tier: number;
  /** Bands (0 = top) it fits in. */
  bands?: number[];
  /** Columns of the floor above that become brick, so you can dig down into this room. */
  digIn?: number[];
  themes?: Theme[];
  /** Fan lengths keyed "col,row". */
  fans?: Record<string, number>;
  /** Rows written under the room's floor (into the top of the room below), so a pool can be sunk into the floor with stone round it. */
  below?: string[];
}

const FILLERS: Room[] = [
  { name: 'flat', trick: 'none', tier: 0, rows: ['      ', '      ', '      ', '   ?  ', '######'] },
  { name: 'stone floor', trick: 'none', tier: 0, rows: ['      ', '      ', '      ', '  ?   ', '@@##@@'] },
  { name: 'ledge', trick: 'none', tier: 0, rows: ['      ', ' ?    ', ' ##H  ', '   H  ', '######'] },
  { name: 'rope gap', trick: 'none', tier: 0.1, bands: [0, 1], rows: ['      ', '      ', '      ', '  --  ', '##  ##'] },
  { name: 'crumbling floor', trick: 'none', tier: 0.1, bands: [0, 1], themes: ['jungle'], rows: ['      ', '      ', '      ', '      ', '##CC##'] },
  { name: 'false floor', trick: 'none', tier: 0.3, bands: [0, 1], themes: ['jungle', 'frost'], rows: ['      ', '      ', '      ', '      ', '###X##'] },
];

const GOLD_ROOMS: Room[] = [
  // climb the ladder to the gold on the stone block
  { name: 'island', trick: 'none', tier: 0, rows: ['  $   ', ' @@H  ', '   H  ', '   H  ', '######'] },
  // let go of the rope over the stone nub
  { name: 'rope drop', trick: 'none', tier: 0.1, rows: ['      ', 'H---- ', 'H   $ ', 'H   @ ', '######'] },
  // a lava pit sunk into the floor: climb the post and go hand over hand
  { name: 'chains over lava', trick: 'none', tier: 0, themes: ['foundry'], rows: ['      ', 'H=&==H', 'H    H', 'H    H', '@LLLL@'], below: ['@@@@@@'] },
  // pools are sunk into the floor with stone all round: walk the surface, dive for the gold
  { name: 'sunken pool', trick: 'none', tier: 0, themes: ['temple'], rows: ['      ', '      ', '      ', '  ?   ', '@~%~~@'], below: ['@@@@@@'] },
  { name: 'deep pool', trick: 'none', tier: 0.1, bands: [0, 1], themes: ['temple'], rows: ['      ', '      ', '      ', '      ', '@~~~~@'], below: ['@~~%~@', '@@@@@@'] },
  { name: 'updraft', trick: 'none', tier: 0, themes: ['frost'], fans: { '2,4': 4 }, rows: ['   $  ', '   @@ ', '      ', '      ', '##^###'] },
];

const DIG_ROOMS: Room[] = [
  // climb up, stand on the lid, dig the brick beside you and drop onto the shelf; walk off the end
  { name: 'lidded shelf', trick: 'dig', tier: 0, rows: ['      ', 'H###  ', 'H@$$  ', 'H@@@  ', '######'] },
  // a gold block on a floating stone: fall onto it through a hole dug in the floor above
  { name: 'sky drop', trick: 'dig', tier: 0.1, bands: [1, 2], digIn: [2], rows: ['      ', '  $   ', '  @   ', '      ', '######'] },
  // dig into the sealed box from the ledge, then dig out through its floor
  { name: 'sealed box', trick: 'dig', tier: 0.15, bands: [0, 1], rows: ['      ', 'H     ', 'H#### ', 'H#$$# ', '@@##@@'] },
  // a stone cellar under the floor: dig down into it from the room above, then dig on through its floor
  { name: 'cellar', trick: 'dig', tier: 0.25, bands: [1], digIn: [1, 2, 3, 4], rows: ['@    @', '@    @', '@    @', '@ $$ @', '@@##@@'] },
  // dig into the brick, drop into your own hole, and walk out along the tunnel under the stone before it fills
  { name: 'tunnel', trick: 'dig', tier: 0.2, rows: ['      ', 'H @@@@', 'H#$$ @', 'H@@@  ', '######'] },
  // gold under two layers of brick: the staircase - dig ahead, step back, dig where you stood, drop in, dig on
  { name: 'deep vault', trick: 'dig', tier: 0.4, bands: [0, 1], rows: ['      ', 'H###@ ', 'H@##@ ', 'H@$$@ ', '######'] },
];

const LEVER_ROOMS: Room[] = [
  // pull the lever up on the ledge: the gate opens for a few seconds - climb down and grab the gold before it shuts
  { name: 'lever gate', trick: 'lever', tier: 0.2, rows: ['      ', ' K  H ', '@@@@H ', '@$$GH ', '######'] },
];

export const ROOM_LIBRARY = { fillers: FILLERS, gold: GOLD_ROOMS, dig: DIG_ROOMS, lever: LEVER_ROOMS };

export interface RoomFlags {
  crumble: boolean;
  trap: boolean;
  lava: boolean;
  water: boolean;
  fans: boolean;
}

export interface RoomLevel {
  level: Level;
  /** The rooms used, by band then column (handy for tests and debugging). */
  layout: string[][];
}

const mirror = (r: Room): Room => ({
  ...r,
  rows: r.rows.map((row) => [...row].reverse().join('')),
  digIn: r.digIn?.map((c) => RW - 1 - c),
  below: r.below?.map((row) => [...row].reverse().join('')),
  fans: r.fans && Object.fromEntries(Object.entries(r.fans).map(([k, v]) => {
    const [c, y] = k.split(',').map(Number);
    return [`${RW - 1 - c},${y}`, v];
  })),
});

function fits(r: Room, band: number, theme: Theme, diff: number, flags: RoomFlags): boolean {
  if (r.tier > diff + 0.02) return false;
  if (r.bands && !r.bands.includes(band)) return false;
  if (r.themes && !r.themes.includes(theme)) return false;
  const rows = [...r.rows, ...(r.below ?? [])].join('');
  if (rows.includes('C') && !flags.crumble) return false;
  if (rows.includes('X') && !flags.trap) return false;
  if (rows.includes('L') && !flags.lava) return false;
  if ((rows.includes('~') || rows.includes('%')) && !flags.water) return false;
  if (rows.includes('^') && !flags.fans) return false;
  return true;
}

/** Build the rooms and shafts of a puzzle level (gold included; exit and wardens come later). Null if it didn't work out. */
export function buildRoomLevel(rng: Rng, theme: Theme, diff: number, flags: RoomFlags): RoomLevel | null {
  // which rooms hold a dig puzzle, which hold gold, which are plain
  const slots = rng.shuffle(Array.from({ length: BANDS * ROOM_X.length }, (_, i) => i));
  const nDig = Math.min(6, 1 + Math.round(diff * 5));
  const nGold = 2 + rng.int(0, 1);
  const chosen: (Room | null)[] = Array(slots.length).fill(null);
  const pick = (pool: Room[], slot: number) => {
    const band = Math.floor(slot / ROOM_X.length);
    const ok = pool.filter((r) => fits(r, band, theme, diff, flags));
    if (!ok.length) return null;
    // theme rooms first when there are any: they carry the element
    const themed = ok.filter((r) => r.themes);
    return rng.pick(themed.length && rng.chance(0.6) ? themed : ok);
  };
  let k = 0;
  for (; k < nDig && k < slots.length; k++) chosen[slots[k]] = pick(DIG_ROOMS, slots[k]);
  // a lever room now and then, in place of a plain gold room
  for (let n = 0; n < nGold && k < slots.length; n++, k++) chosen[slots[k]] = n === 0 && rng.chance(0.25 + diff * 0.35) ? pick(LEVER_ROOMS, slots[k]) : pick(GOLD_ROOMS, slots[k]);
  for (; k < slots.length; k++) chosen[slots[k]] = pick(FILLERS, slots[k]);

  const mirrored = chosen.map(() => rng.chance(0.5));

  // shafts: which link the bands with ladders, and later on a one-way drop or two
  const ladderCols: number[][] = [];
  const dropCols: number[] = [];
  for (let b = 0; b + 1 < BANDS; b++) {
    const order = rng.shuffle([...GUTTERS]);
    // two or three ways between bands, so one warden on a ladder doesn't block the only route
    ladderCols.push(order.slice(0, rng.int(2, 3)));
    dropCols.push(ladderCols[b].length < 3 && diff > 0.3 && rng.chance(0.3 + diff * 0.4) ? order[3] : -1);
  }
  let startX = -1;

  // lay it all out; rooms whose gold turns out to be out of reach (or whose trick or water leaks) get swapped out
  for (let attempt = 0; attempt < 8; attempt++) {
    const built = stamp(chosen, mirrored, ladderCols, dropCols, theme, rng, startX);
    if (!built) return null;
    startX = built.level.player.x;
    const bad = [...new Set([...badSlots(built), ...built.leaks])];
    if (!bad.length) {
      if (built.level.gold.reduce((s, v) => s + v, 0) < 3) return null;
      return { level: built.level, layout: built.layout };
    }
    // try something else from the same kind of room, and settle for a plain one if that keeps failing
    for (const slot of bad) {
      const room = chosen[slot];
      const pool = attempt < 4 && room ? (DIG_ROOMS.includes(room) ? DIG_ROOMS : LEVER_ROOMS.includes(room) ? LEVER_ROOMS : GOLD_ROOMS.includes(room) ? GOLD_ROOMS : FILLERS) : FILLERS;
      chosen[slot] = pick(pool, slot) ?? FILLERS[0];
      mirrored[slot] = rng.chance(0.5);
    }
  }
  return null;
}

interface Stamped {
  level: Level;
  layout: string[][];
  rooms: { slot: number; room: Room; x0: number; y0: number }[];
  /** Rooms whose pool isn't walled in (or couldn't be sunk into the floor). */
  leaks: number[];
}

const LIQUID = '~%L';
const WALL = '#@XCw';

/** Write the chosen rooms and the shafts into a level. */
function stamp(chosen: (Room | null)[], mirrored: boolean[], ladderCols: number[][], dropCols: number[], theme: Theme, rng: Rng, startX: number): Stamped | null {
  const grid: string[][] = Array.from({ length: ROOMS_H }, () => Array(ROOMS_W).fill(' '));
  for (let x = 0; x < ROOMS_W; x++) grid[ROOMS_H - 1][x] = '@';
  const fanLens: Record<string, number> = {};
  const layout: string[][] = Array.from({ length: BANDS }, () => []);
  const rooms: Stamped['rooms'] = [];
  const hanging: [number, number][] = [];
  const owner = new Map<string, number>();
  for (let s = 0; s < chosen.length; s++) {
    const band = Math.floor(s / ROOM_X.length);
    let room = chosen[s] ?? FILLERS[0];
    if (mirrored[s]) room = mirror(room);
    const x0 = ROOM_X[s % ROOM_X.length], y0 = band * RH;
    layout[band].push(room.name);
    rooms.push({ slot: s, room, x0, y0 });
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) owner.set(`${x0 + x},${y0 + y}`, s);
    for (let y = 0; y < RH; y++)
      for (let x = 0; x < RW; x++) {
        let c = room.rows[y][x];
        if (c === '?') c = rng.chance(0.45) ? '$' : ' ';
        if (c === '&') {
          c = '=';
          hanging.push([x0 + x, y0 + y]);
        }
        grid[y0 + y][x0 + x] = c;
      }
    for (const [key, len] of Object.entries(room.fans ?? {})) {
      const [c, y] = key.split(',').map(Number);
      fanLens[`${x0 + c},${y0 + y}`] = len;
    }
    if (room.digIn && band > 0) for (const c of room.digIn) grid[y0 - 1][x0 + c] = '#';
  }

  // shafts: a stone floor under each, then the ladders and drops between bands
  for (let b = 0; b < BANDS; b++) for (const g of GUTTERS) grid[b * RH + RH - 1][g] = '@';
  ladderCols.forEach((cols, b) => {
    for (const g of cols) for (let y = b * RH + RH - 1; y <= (b + 1) * RH + RH - 2; y++) grid[y][g] = 'H';
    if (dropCols[b] >= 0) grid[b * RH + RH - 1][dropCols[b]] = ' ';
  });

  // sunk pools go in last, over the top of the room below; they have to land on open space there
  const leaks = new Set<number>();
  for (const { slot, room, x0, y0 } of rooms)
    room.below?.forEach((row, k) => {
      const y = y0 + RH + k;
      for (let x = 0; x < RW; x++) {
        const c = row[x];
        if (y >= ROOMS_H) {
          if (c !== '@') leaks.add(slot);
          continue;
        }
        const was = grid[y][x0 + x];
        // ...and mustn't cap a ladder climbing up out of that room
        if ((was !== ' ' && was !== c) || (c !== ' ' && grid[y + 1]?.[x0 + x] === 'H')) leaks.add(slot);
        else {
          grid[y][x0 + x] = c;
          owner.set(`${x0 + x},${y}`, slot);
        }
      }
    });
  // ...and every pool has to be walled in: no open space, ladder or rope beside or under it
  for (let y = 0; y < ROOMS_H; y++)
    for (let x = 0; x < ROOMS_W; x++) {
      const c = grid[y][x];
      if (!LIQUID.includes(c)) continue;
      const kind = c === 'L' ? 'L' : '~%';
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y + 1]]) {
        if (nx < 0 || nx >= ROOMS_W || ny >= ROOMS_H) continue;
        const n = grid[ny][nx];
        if (!WALL.includes(n) && !kind.includes(n)) leaks.add(owner.get(`${x},${y}`) ?? -1);
      }
    }
  leaks.delete(-1);

  // the runner starts on the bottom band, in a shaft or on open floor
  const wy = ROOMS_H - 3;
  const starts: number[] = [];
  for (let x = 0; x < ROOMS_W; x++) if (grid[wy][x] === ' ' && '#@'.includes(grid[wy + 1][x])) starts.push(x);
  if (!starts.length) return null;
  grid[wy][starts.includes(startX) ? startX : rng.pick(starts)] = 'P';

  const level = levelFromRows(grid.map((r) => r.join('')), theme, 'rooms', { fanLens });
  for (const [x, y] of hanging) level.setGold(x, y, 0, true);
  return { level, layout, rooms, leaks: [...leaks] };
}

/** Rooms that spoil the level: gold you can't get to at all, or a dig/lever room you can get into without its trick. */
function badSlots({ level, rooms }: Stamped): number[] {
  const p = level.player;
  const start = level.idx(p.x, p.y, p.z);
  const fired = withReachableTriggersFired(level) ?? level;
  const all = reach(buildGraph(fired, true), start);
  const dig = reach(buildGraph(level, true), start);
  const walk = reach(buildGraph(level, false), start);
  const bad: number[] = [];
  for (const { slot, room, x0, y0 } of rooms) {
    let spoilt = false;
    for (let y = y0; y < y0 + RH && !spoilt; y++)
      for (let x = x0; x < x0 + RW; x++) {
        const i = level.idx(x, y, 0);
        if (!level.gold[i]) continue;
        // every dig room's gold has to need its dig, and a lever room's gold its lever
        if (!all[i] || (room.trick === 'dig' && walk[i]) || (room.trick === 'lever' && dig[i])) spoilt = true;
      }
    if (spoilt) bad.push(slot);
  }
  return bad;
}

/** A spot to put the exit: somewhere every piece of gold leads to, high up and away from the start. */
export function exitSpot(level: Level, rng: Rng): number {
  const g = buildGraph(level, true);
  const p = level.player;
  const start = level.idx(p.x, p.y, p.z);
  const sets = [reach(g, start)];
  for (let i = 0; i < g.n; i++) if (level.gold[i]) sets.push(reach(g, i));
  const { w, h } = level;
  const cands: number[] = [];
  for (let i = 0; i < g.n; i++) {
    if (!sets.every((r) => r[i]) || level.gold[i] || i === start) continue;
    const x = i % w, y = Math.floor(i / w) % h;
    if (level.get(x, y, 0) !== 0 || !isPassable(level.get(x, y, 0)) || support(g.world, x, y, 0) !== S.STAND) continue;
    if (Math.abs(x - p.x) + Math.abs(y - p.y) < 8) continue;
    cands.push(i);
  }
  if (!cands.length) return -1;
  const top = Math.min(...cands.map((i) => Math.floor(i / w) % h));
  return rng.pick(cands.filter((i) => Math.floor(i / w) % h === top));
}

