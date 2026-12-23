// Level data: a 3D grid of tiles. Side-view levels are simply one cell deep (d = 1).
// Coordinates: x right, y DOWN (row 0 is the top), z toward the viewer (iso only).

export const T = {
  EMPTY: 0,
  BRICK: 1, // diggable
  STONE: 2, // solid, cannot be dug
  LADDER: 3,
  BAR: 4, // hand-over-hand rope/bar (meta 1 = metal, won't burn)
  TRAP: 5, // looks like brick, you fall through
  EXIT: 6, // opens when all gold is collected
  WOOD: 7, // solid, burns
  CRUMBLE: 8, // breaks shortly after being stood on
  LAVA: 9,
  WATER: 10,
  FAN: 11, // meta: direction (low 3 bits) | stream length << 3
  JET: 12, // periodic flame burst upward
  HOLE: 13, // runtime only: a dug (or blasted) brick
  // Triggers: meta low 2 bits = channel (which phase blocks a trigger controls)
  PHASE_ON: 14, // phase block, currently solid
  PHASE_OFF: 15, // phase block, currently gone (drawn as a ghost)
  LEVER: 16, // wall: Use it; phases its channel for a while
  SWITCH: 17, // wall: Use it; toggles its channel for good
  PLATE: 18, // floor: one use, permanent (wardens can set it off)
  TRIPWIRE: 19, // floor: one use, sets off armed bombs on its channel
  SECRET: 20, // floor: an invisible plate
  HIDE: 21, // alcove: wardens ignore you while you're in it
  HIDDEN_LADDER: 22, // empty air until the last gold is taken, then a ladder (the originals' escape ladder)
} as const;

/** Bomb types, as in the iso classics. Line bombs blast 2 cells each way (more with powder kegs). */
export const BOMB = { X: 1, Y: 2, Z: 3, CROSS: 4, STAR: 5, BURST: 6 } as const;
export const BOMB_NAMES = ['', 'X', 'Y', 'Z', 'CROSS', 'STAR', 'BURST'];
/** Pickup codes in Level.items: 1-6 one bomb of that type, 9-14 five of them, POWDER_KEG extends blasts. */
export const ITEM = { PACK: 8, POWDER_KEG: 20 } as const;

/** Power-ups (item codes). You hold one at a time and fire it with Use; Extra lives are instant. */
export const POWER = { LIFE: 32, GHOSTLIGHT: 33, BRICKSKIN: 34, BOULDER: 35, TREAD_MINE: 36, PLUNGER: 37, MASK: 38, FOOLS_GOLD: 39 } as const;
export const POWER_NAMES: Record<number, string> = {
  32: 'Extra Life', 33: 'Ghostlight', 34: 'Brickskin', 35: 'Boulder', 36: 'Tread Mines', 37: 'Plunger', 38: 'Warden Mask', 39: 'Fool\'s Gold',
};
export function isPower(code: number) {
  return code >= POWER.LIFE && code <= POWER.FOOLS_GOLD;
}

export interface ArmedBomb extends Vec3 {
  type: number;
  channel: number;
}

export const TRIGGER_TILES: number[] = [T.LEVER, T.SWITCH, T.PLATE, T.TRIPWIRE, T.SECRET];
export function channelOf(meta: number) {
  return meta & 3;
}
export type Tile = number;

export const FAN_DIR = { LEFT: 0, RIGHT: 1, UP: 2, BACK: 3, FRONT: 4 } as const;
export const DIR_VEC: ReadonlyArray<readonly [number, number, number]> = [
  [-1, 0, 0],
  [1, 0, 0],
  [0, -1, 0],
  [0, 0, -1],
  [0, 0, 1],
];

export type Theme = 'jungle' | 'temple' | 'foundry' | 'frost';
export const THEMES: Theme[] = ['jungle', 'temple', 'foundry', 'frost'];
export type Mode = 'side' | 'iso';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The three wardens: blue ones patrol a set path, purple ones wander, dark ones hunt you. */
export type WardenKind = 'chaser' | 'patrol' | 'wanderer';
export const WARDEN_KINDS: WardenKind[] = ['chaser', 'patrol', 'wanderer'];
export interface WardenSpawn extends Vec3 {
  kind?: WardenKind;
}

const CHAR_TO_TILE: Record<string, [Tile, number]> = {
  ' ': [T.EMPTY, 0], '.': [T.EMPTY, 0], '#': [T.BRICK, 0], '@': [T.STONE, 0], H: [T.LADDER, 0],
  '-': [T.BAR, 0], '=': [T.BAR, 1], X: [T.TRAP, 0], E: [T.EXIT, 0], W: [T.WOOD, 0], C: [T.CRUMBLE, 0],
  L: [T.LAVA, 0], '~': [T.WATER, 0], J: [T.JET, 0], G: [T.PHASE_ON, 0], g: [T.PHASE_OFF, 0], K: [T.LEVER, 0],
  k: [T.SWITCH, 0], T: [T.PLATE, 0], t: [T.TRIPWIRE, 0], s: [T.SECRET, 0], O: [T.HIDE, 0], h: [T.HIDDEN_LADDER, 0],
};

function tileChar(t: Tile, meta: number): string {
  switch (t) {
    case T.BRICK: case T.HOLE: return '#';
    case T.STONE: return '@';
    case T.LADDER: return 'H';
    case T.BAR: return meta ? '=' : '-';
    case T.TRAP: return 'X';
    case T.EXIT: return 'E';
    case T.WOOD: return 'W';
    case T.CRUMBLE: return 'C';
    case T.LAVA: return 'L';
    case T.WATER: return '~';
    case T.JET: return 'J';
    case T.FAN: return 'F';
    case T.PHASE_ON: return 'G';
    case T.PHASE_OFF: return 'g';
    case T.LEVER: return 'K';
    case T.SWITCH: return 'k';
    case T.PLATE: return 'T';
    case T.TRIPWIRE: return 't';
    case T.SECRET: return 's';
    case T.HIDE: return 'O';
    case T.HIDDEN_LADDER: return 'h';
    default: return '.';
  }
}

export interface LevelJSON {
  version: 1;
  name: string;
  mode: Mode;
  theme: Theme;
  w: number;
  h: number;
  d: number;
  /** layers[z][y] is a row string; see CHAR_TO_TILE. Fans are 'F' with direction in `fans`. */
  layers: string[][];
  fans: [number, number, number, number][]; // x, y, z, meta
  gold: [number, number, number][];
  wardens: ([number, number, number] | [number, number, number, number])[]; // optional 4th = WARDEN_KINDS index
  player: [number, number, number];
  seed?: string;
  /** Tutorial text shown while playing. */
  hint?: string;
  /** Channel (meta) for triggers and phase blocks: x, y, z, meta. */
  metas?: [number, number, number, number][];
  /** Pickups: x, y, z, item code. */
  items?: [number, number, number, number][];
  /** Bombs wired to trip wires: x, y, z, type, channel. */
  armed?: [number, number, number, number, number][];
}

export class Level {
  tiles: Uint8Array;
  meta: Uint8Array;
  gold: Uint8Array;
  /** Bomb pickups and powder kegs (see ITEM). */
  items: Uint8Array;
  armed: ArmedBomb[] = [];
  wardens: WardenSpawn[] = [];
  player: Vec3 = { x: 0, y: 0, z: 0 };
  name = 'Untitled';
  seed?: string;
  hint?: string;

  constructor(
    public w: number,
    public h: number,
    public d: number,
    public mode: Mode = d > 1 ? 'iso' : 'side',
    public theme: Theme = 'jungle',
  ) {
    const n = w * h * d;
    this.tiles = new Uint8Array(n);
    this.meta = new Uint8Array(n);
    this.gold = new Uint8Array(n);
    this.items = new Uint8Array(n);
  }

  idx(x: number, y: number, z: number): number {
    return (z * this.h + y) * this.w + x;
  }
  inside(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d;
  }
  /** Out-of-bounds reads as solid stone, so nothing walks or falls out of the world. */
  get(x: number, y: number, z: number): Tile {
    return this.inside(x, y, z) ? this.tiles[this.idx(x, y, z)] : T.STONE;
  }
  set(x: number, y: number, z: number, t: Tile, meta = 0) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.tiles[i] = t;
    this.meta[i] = meta;
  }
  getMeta(x: number, y: number, z: number): number {
    return this.inside(x, y, z) ? this.meta[this.idx(x, y, z)] : 0;
  }
  hasGold(x: number, y: number, z: number): boolean {
    return this.inside(x, y, z) && this.gold[this.idx(x, y, z)] > 0;
  }
  setGold(x: number, y: number, z: number, on: boolean) {
    if (this.inside(x, y, z)) this.gold[this.idx(x, y, z)] = on ? 1 : 0;
  }
  goldCount(): number {
    let n = 0;
    for (const g of this.gold) n += g;
    return n;
  }

  clone(): Level {
    const l = new Level(this.w, this.h, this.d, this.mode, this.theme);
    l.tiles.set(this.tiles);
    l.meta.set(this.meta);
    l.gold.set(this.gold);
    l.items.set(this.items);
    l.armed = this.armed.map((b) => ({ ...b }));
    l.wardens = this.wardens.map((m) => ({ ...m }));
    l.player = { ...this.player };
    l.name = this.name;
    l.seed = this.seed;
    l.hint = this.hint;
    return l;
  }

  /** Copy into a new grid of a different size, keeping the overlapping region. */
  resized(w: number, h: number, d: number): Level {
    const l = new Level(w, h, d, d > 1 ? 'iso' : 'side', this.theme);
    for (let z = 0; z < Math.min(d, this.d); z++)
      for (let y = 0; y < Math.min(h, this.h); y++)
        for (let x = 0; x < Math.min(w, this.w); x++) {
          const i = this.idx(x, y, z);
          const j = l.idx(x, y, z);
          l.tiles[j] = this.tiles[i];
          l.meta[j] = this.meta[i];
          l.gold[j] = this.gold[i];
          l.items[j] = this.items[i];
        }
    l.armed = this.armed.filter((b) => l.inside(b.x, b.y, b.z));
    l.wardens = this.wardens.filter((m) => l.inside(m.x, m.y, m.z));
    l.player = l.inside(this.player.x, this.player.y, this.player.z) ? { ...this.player } : { x: 0, y: 0, z: 0 };
    l.name = this.name;
    return l;
  }

  toJSON(): LevelJSON {
    const layers: string[][] = [];
    const fans: [number, number, number, number][] = [];
    const gold: [number, number, number][] = [];
    const metas: [number, number, number, number][] = [];
    const items: [number, number, number, number][] = [];
    for (let z = 0; z < this.d; z++) {
      const rows: string[] = [];
      for (let y = 0; y < this.h; y++) {
        let row = '';
        for (let x = 0; x < this.w; x++) {
          const i = this.idx(x, y, z);
          row += tileChar(this.tiles[i], this.meta[i]);
          if (this.tiles[i] === T.FAN) fans.push([x, y, z, this.meta[i]]);
          if (this.gold[i]) gold.push([x, y, z]);
          if (this.items[i]) items.push([x, y, z, this.items[i]]);
          if (this.tiles[i] >= T.PHASE_ON && this.tiles[i] <= T.SECRET && this.meta[i]) metas.push([x, y, z, this.meta[i]]);
        }
        rows.push(row);
      }
      layers.push(rows);
    }
    return {
      version: 1,
      name: this.name,
      mode: this.mode,
      theme: this.theme,
      w: this.w,
      h: this.h,
      d: this.d,
      layers,
      fans,
      gold,
      wardens: this.wardens.map((m) => (m.kind && m.kind !== 'chaser' ? [m.x, m.y, m.z, WARDEN_KINDS.indexOf(m.kind)] : [m.x, m.y, m.z])),
      player: [this.player.x, this.player.y, this.player.z],
      seed: this.seed,
      hint: this.hint,
      ...(metas.length ? { metas } : {}),
      ...(items.length ? { items } : {}),
      ...(this.armed.length ? { armed: this.armed.map((b) => [b.x, b.y, b.z, b.type, b.channel] as [number, number, number, number, number]) } : {}),
    };
  }

  static fromJSON(j: LevelJSON): Level {
    const l = new Level(j.w, j.h, j.d, j.mode, j.theme);
    l.name = j.name;
    l.seed = j.seed;
    l.hint = j.hint;
    for (let z = 0; z < j.d; z++)
      for (let y = 0; y < j.h; y++) {
        const row = j.layers[z]?.[y] ?? '';
        for (let x = 0; x < j.w; x++) {
          const [t, m] = CHAR_TO_TILE[row[x] ?? ' '] ?? [T.EMPTY, 0];
          l.set(x, y, z, t, m);
        }
      }
    for (const [x, y, z, m] of j.fans) l.set(x, y, z, T.FAN, m);
    for (const [x, y, z] of j.gold) l.setGold(x, y, z, true);
    for (const [x, y, z, m] of j.metas ?? []) if (l.inside(x, y, z)) l.meta[l.idx(x, y, z)] = m;
    for (const [x, y, z, c] of j.items ?? []) if (l.inside(x, y, z)) l.items[l.idx(x, y, z)] = c;
    l.armed = (j.armed ?? []).map(([x, y, z, type, channel]) => ({ x, y, z, type, channel }));
    // levels saved before the wardens got their name kept them under `monks`
    l.wardens = (j.wardens ?? (j as unknown as { monks?: LevelJSON['wardens'] }).monks ?? []).map(([x, y, z, k]) => ({ x, y, z, kind: WARDEN_KINDS[k ?? 0] ?? 'chaser' }));
    l.player = { x: j.player[0], y: j.player[1], z: j.player[2] };
    return l;
  }
}

export function fanMeta(dir: number, len: number): number {
  return (dir & 7) | (Math.min(31, len) << 3);
}
export function fanDir(meta: number): number {
  return meta & 7;
}
export function fanLen(meta: number): number {
  return meta >> 3 || 6;
}

/**
 * Build a side-view level from text rows. Tiles as in LevelJSON plus:
 * G/g phase block (starts solid/gone), K lever, k switch, T plate, t trip wire, s secret plate, O alcove,
 * '$' gold, '%' gold under water, '*' gold on a vine, '&' on a chain, '+' on a ladder, 'M' chaser warden, 'B' patrolling warden, 'V' wandering warden, 'P' runner, '^' up-fan, '<' '>' side fans.
 * Fan stream lengths default to 6; pass `fanLens` keyed "x,y" to override.
 */
export function levelFromRows(
  rows: string[],
  theme: Theme,
  name: string,
  opts: {
    hint?: string;
    fanLens?: Record<string, number>;
    /** Channel for triggers / phase blocks, keyed "x,y" (default 0). */
    channels?: Record<string, number>;
    /** Pickups keyed "x,y" -> item code. */
    items?: Record<string, number>;
    armed?: ArmedBomb[];
  } = {},
): Level {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const l = new Level(w, h, 1, 'side', theme);
  l.name = name;
  l.hint = opts.hint;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = rows[y][x] ?? ' ';
      const len = opts.fanLens?.[`${x},${y}`] ?? 6;
      if (c === '$') l.setGold(x, y, 0, true);
      else if (c === '*' || c === '&' || c === '+') {
        // gold hanging on a vine or a chain, or sitting on a ladder rung
        l.set(x, y, 0, c === '+' ? T.LADDER : T.BAR, c === '&' ? 1 : 0);
        l.setGold(x, y, 0, true);
      } else if (c === '%') {
        l.set(x, y, 0, T.WATER);
        l.setGold(x, y, 0, true);
      }
      else if (c === 'M') l.wardens.push({ x, y, z: 0, kind: 'chaser' });
      else if (c === 'B') l.wardens.push({ x, y, z: 0, kind: 'patrol' });
      else if (c === 'V') l.wardens.push({ x, y, z: 0, kind: 'wanderer' });
      else if (c === 'P') l.player = { x, y, z: 0 };
      else if (c === '^') l.set(x, y, 0, T.FAN, fanMeta(FAN_DIR.UP, len));
      else if (c === '<') l.set(x, y, 0, T.FAN, fanMeta(FAN_DIR.LEFT, len));
      else if (c === '>') l.set(x, y, 0, T.FAN, fanMeta(FAN_DIR.RIGHT, len));
      else {
        const [t, m] = CHAR_TO_TILE[c] ?? [T.EMPTY, 0];
        l.set(x, y, 0, t, m || (opts.channels?.[`${x},${y}`] ?? 0));
      }
      const item = opts.items?.[`${x},${y}`];
      if (item) l.items[l.idx(x, y, 0)] = item;
    }
  l.armed = opts.armed ?? [];
  return l;
}
