// Designed campaign levels: each one drawn by hand around a single idea, with a written brief
// saying why everything is where it is (see docs/level-design.md). They're fixed data - the
// campaign never regenerates them - and test/designed.test.ts holds every one to the brief.

import { Level, levelFromRows, type Theme } from '../core/level';

/** The idea a level is built around. */
export type Archetype =
  // classic layouts
  | 'ladder forest' | 'rope field' | 'trap field' | 'shelves' | 'brick mass' | 'pyramid' | 'mirror'
  | 'picture' | 'channels' | 'gold race' | 'red herring'
  // digging
  | 'timed dig' | 'staircase' | 'dig and drop' | 'sealed pockets'
  // wardens as puzzle pieces
  | 'warden bridge' | 'warden lure' | 'warden carrier' | 'warden plug' | 'warden ride'
  // flow
  | 'descent' | 'climb' | 'round trip' | 'escape ladder' | 'out of reach'
  // elements
  | 'crumble bridges' | 'false floors' | 'vines' | 'basins' | 'flooded' | 'aqueduct' | 'dive'
  | 'lava river' | 'jet corridor' | 'burning walls' | 'fan tower' | 'wind tunnel' | 'gusts'
  // Devices
  | 'lever gate' | 'switches' | 'plates' | 'bombs' | 'alcove';

/**
 * Tricks the level can't be finished without. The design checks prove each one: take it away
 * and the solver can no longer finish the level.
 */
export type Need = 'dig' | 'ropes' | 'trap bricks' | 'fans' | 'triggers' | 'hidden ladder';

export interface Brief {
  /** The trick or set piece, in a line. */
  idea: string;
  archetype: Archetype;
  /** Why the runner starts where they do. */
  start: string;
  /** Why the exit is where it is. */
  exit: string;
  /** Each warden's job: guard, carrier, bridge, hunter, plug... */
  wardens?: string;
  /** What the player learns or practises. */
  teaches: string;
  needs?: Need[];
  /**
   * Needs something the solver and bot don't model (a warden as a bridge, a bomb): a scripted
   * playthrough in the tests stands in for them.
   */
  scripted?: boolean;
}

export interface Designed {
  name: string;
  brief: Brief;
  /**
   * The map in the levelFromRows legend ('h' hidden ladder): 28 x 16 as a rule, bigger (any
   * rectangle) when the idea earns the room - see "Big levels" in docs/level-design.md.
   */
  rows: string[];
  hint?: string;
  fanLens?: Record<string, number>;
  channels?: Record<string, number>;
  items?: Record<string, number>;
  /**
   * Pits a hunting warden is meant to fall into and fill, so you can walk across its head. The design
   * checks prove the level can't be done without them filled, can be with them, and that the wardens
   * really do fill them while you wait at the start.
   */
  plugs?: [number, number][];
  /**
   * The order to take the gold in, where the order is the puzzle (floors that only carry you once):
   * the reference solution. The design checks have the bot follow it to prove the level can be won.
   */
  route?: [number, number][];
  /**
   * Help only the wardens can give: gold out of the runner's reach that a warden picks up and brings down,
   * or a plate out of reach that a warden steps on. The design checks prove the level can't be done
   * without it, that the wardens really deliver it while the runner waits, and that it can be won from there.
   */
  assists?: Assists;
}

export interface Assists {
  /** Gold the wardens carry to you: each piece where it is laid, out of the runner's reach. */
  gold?: [number, number][];
  /** Plates (or hidden plates) out of the runner's reach that a warden sets off: the plate tile itself. */
  plates?: [number, number][];
  /** Where the runner waits while the wardens deliver (it must be reachable from the start); default the start. */
  wait?: [number, number];
  /** While it waits, the runner keeps a hole dug on this side (a carrier caught in it drops its gold beside you). */
  dig?: 'left' | 'right';
}

export interface Chapter {
  title: string;
  /** What the chapter is for in the world's arc. */
  role: string;
  /** Still being tried out: judged on how much planning its levels take, not held to the warden-danger curve. */
  pilot?: boolean;
  levels: Designed[];
}

/** The usual 2D map, and the smallest: a level is 28 x 16 unless its idea needs more room. */
export const SIDE_W = 28;
export const SIDE_H = 16;

/**
 * What's wrong with a designed map's shape, or null if it's fine: any rectangle at least
 * 28 x 16 (every row the same width). There's no upper limit - big levels scroll.
 */
export function mapShapeProblem(rows: string[]): string | null {
  if (!rows.length) return 'no rows';
  const w = rows[0].length;
  if (rows.some((r) => r.length !== w)) return `ragged: rows from ${Math.min(...rows.map((r) => r.length))} to ${Math.max(...rows.map((r) => r.length))} wide`;
  if (w < SIDE_W || rows.length < SIDE_H) return `${w} x ${rows.length} is smaller than ${SIDE_W} x ${SIDE_H}`;
  return null;
}

/** The bot's play-time limit for a 28 x 16 level, in game seconds. */
export const BOT_TIME = 300;

/**
 * How long the bot gets to win a level: BOT_TIME for a map up to 28 x 16, and more in proportion to
 * the map's area beyond that (a bigger map is a longer walk). Only ever a limit - a win stops early.
 */
export function botTimeFor(level: { w: number; h: number }, base = BOT_TIME): number {
  return base * Math.max(1, (level.w * level.h) / (SIDE_W * SIDE_H));
}

export function buildDesigned(d: Designed, theme: Theme): Level {
  return levelFromRows(d.rows, theme, d.name, { hint: d.hint, fanLens: d.fanLens, channels: d.channels, items: d.items });
}
