// The difficulty curve a designed world is held to (docs/level-design.md, criterion 6). Difficulty is
// measured by how often the warden-aware bot wins each level with its wardens about; a chapter's average
// has to land in its band. Bands fall across a world in a sawtooth: each chapter is a little harder
// than the one before, the chapter 5 breather eases off, and later worlds sit a step harder again.

import { autoplay } from '../core/bot';
import { buildDesigned, botTimeFor, type Designed } from './design';
import { DESIGNED } from '.';
import { WORLDS, campaignSpec, simOptsFor } from '../game/campaign';

/** Bot win rate with wardens, [lowest, highest], for chapter 0 (primers) to chapter 10 of the first world. */
const BANDS: [number, number][] = [
  [0.95, 1], // primers
  [0.9, 1],
  [0.85, 1],
  [0.8, 0.97],
  [0.7, 0.92],
  [0.8, 1], // breather
  [0.6, 0.88],
  [0.55, 0.82],
  [0.5, 0.78],
  [0.4, 0.72],
  [0.35, 0.68],
];

/** The steeper bands for chapters designed from 2026-11-17 on: a level only has to be beatable, so the
 *  hardest chapters average 10-35% and their hardest levels win about one run in ten. */
const STEEP_BANDS: [number, number][] = [
  ...BANDS.slice(0, 4),
  [0.4, 0.75],
  [0.55, 0.9], // breather
  [0.3, 0.65],
  [0.25, 0.55],
  [0.2, 0.5],
  [0.15, 0.45],
  [0.1, 0.35],
];

/** The first chapter of each world held to the steep bands; the ones before keep the bands they were built to. */
const STEEP_FROM: Record<string, number> = { earth: 11, water: 7, fire: 4, air: 7 };

/** No chapter's band asks for less than this: every level must still be beatable. */
const FLOOR = 0.1;

/** How much harder each later world's bands sit than the first's. */
const WORLD_STEP = 0.04;

/** Is this chapter of this world held to the steep bands? */
export function isSteep(worldId: string, chapter: number): boolean {
  return chapter >= (STEEP_FROM[worldId] ?? 0);
}

export function chapterBand(world: number, chapter: number): [number, number] {
  const steep = isSteep(WORLDS[world]?.id, chapter);
  const bands = steep ? STEEP_BANDS : BANDS;
  const [lo, hi] = bands[Math.min(chapter, bands.length - 1)];
  const shift = Math.max(0, world - 1) * WORLD_STEP;
  return [Math.max(steep ? FLOOR : 0, lo - shift), Math.min(1, hi - (chapter > 0 ? shift : 0))];
}

export const CURVE_SEEDS = ['a', 'b', 'c', 'd', 'e', 'f'];

export interface LevelMeasure {
  name: string;
  index: number;
  /** Wins out of CURVE_SEEDS with wardens; null for warden-plug and warden-helper levels (proven another way). */
  wins: number | null;
}

/** Play one designed level the way the curve measures it. */
export function measureLevel(world: number, index: number, d: Designed): LevelMeasure {
  if (d.plugs || d.assists) return { name: d.name, index, wins: null };
  const level = buildDesigned(d, WORLDS[world].theme);
  const opts = { wardens: true, ...simOptsFor(campaignSpec(world, index, 'side').difficulty), maxTime: botTimeFor(level), order: d.route?.map(([x, y]) => [x, y, 0] as [number, number, number]) };
  const wins = CURVE_SEEDS.filter((seed) => autoplay(level, { ...opts, seed }).ok).length;
  return { name: d.name, index, wins };
}

export interface ChapterMeasure {
  chapter: number;
  title: string;
  /** Average win rate over the chapter's measurable levels. */
  rate: number;
  band: [number, number];
  levels: LevelMeasure[];
  pilot?: boolean;
}

/** Measure every designed chapter of a world. */
export function measureWorld(worldId: string): ChapterMeasure[] {
  const world = WORLDS.findIndex((w) => w.id === worldId);
  let index = 0;
  return (DESIGNED[worldId] ?? []).map((c, chapter) => {
    const levels = c.levels.map((d) => measureLevel(world, index++, d));
    const counted = levels.filter((l) => l.wins !== null);
    const rate = counted.reduce((s, l) => s + l.wins!, 0) / Math.max(1, counted.length * CURVE_SEEDS.length);
    return { chapter, title: c.title, rate, band: chapterBand(world, chapter), levels, pilot: c.pilot };
  });
}
