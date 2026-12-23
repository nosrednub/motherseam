// The campaign: Training Grounds, then four elemental worlds that ramp from gentle to hard.

import { Level, type Theme } from '../core/level';
import { generate, type LevelSpec } from '../core/generator';
import { TRAINING, ELEMENT_INTROS, SHOWCASE } from './tutorials';
import { BUNDLED_FIXES } from './fixes';
import { loadFixes } from './store';
import { designedLevels } from '../levels';
import { buildDesigned } from '../levels/design';
import { settings } from './settings';

/** 2D (side-view) and Iso levels are separate tracks, so you can play through either one. */
export type Track = 'side' | 'iso';
export const TRACKS: Track[] = ['side', 'iso'];
export const TRACK_NAMES: Record<Track, string> = { side: '2D', iso: 'Iso' };

export interface World {
  id: string;
  theme: Theme;
  name: string;
  element: string;
  blurb: string;
  count: Record<Track, number>;
  /**
   * Clear this many 2D levels (or half as many Iso levels) of the previous world to unlock: its primers
   * and first two chapters, where the world's skills are taught. The rest are there to come back to.
   */
  unlockAfter?: number;
}

/** 100 levels a world, after the handful of wordless primers that open it. A world with more designed
 *  levels than that (extra finale levels, say) grows to hold them all. */
export const SIDE_PER_WORLD = 105;
export const ISO_PER_WORLD = 30;
const per = (id: string): Record<Track, number> => ({ side: Math.max(SIDE_PER_WORLD, designedLevels(id).length), iso: ISO_PER_WORLD });

export const WORLDS: World[] = [
  { id: 'training', theme: 'jungle', name: 'Training Grounds', element: 'Basics', blurb: 'Learn to run, climb, dig and trap wardens.', count: { side: TRAINING.side.length, iso: TRAINING.iso.length } },
  { id: 'earth', theme: 'jungle', name: 'Jungle Ruins', element: 'Earth', blurb: 'Crumbling floors, trap bricks and vine ropes.', count: per('earth') },
  { id: 'water', theme: 'temple', name: 'Sunken Temple', element: 'Water', blurb: 'Swim for gold. Watch your breath.', count: per('water'), unlockAfter: 25 },
  { id: 'fire', theme: 'foundry', name: 'Fire Foundry', element: 'Fire', blurb: 'Lava pits, flame jets and burning crates.', count: per('fire'), unlockAfter: 25 },
  { id: 'air', theme: 'frost', name: 'Frost Spires', element: 'Air', blurb: 'Wind fans push you around and lift you up.', count: per('air'), unlockAfter: 25 },
];

/** Progress key for a world's track. */
export function trackKey(world: number, track: Track): string {
  return track === 'side' ? WORLDS[world].id : `${WORLDS[world].id}:iso`;
}

export function levelSeed(world: number, index: number, track: Track): string {
  return track === 'side' ? `${WORLDS[world].id}-${index + 1}` : `${WORLDS[world].id}-iso-${index + 1}`;
}

/** Overall progress through the elemental worlds, 0..1. */
function progress(world: number, index: number, track: Track) {
  // always over the standard world length: a world that grows extra levels past it doesn't soften the
  // ones before them (and its extras play a touch harder than its last regular level)
  return (world - 1 + index / (track === 'side' ? SIDE_PER_WORLD : ISO_PER_WORLD)) / (WORLDS.length - 1);
}

export function campaignSpec(world: number, index: number, track: Track = 'side'): LevelSpec {
  const w = WORLDS[world];
  const p = progress(world, index, track);
  const difficulty = Math.min(1, 0.02 + p * 0.95);
  // Jungle Ruins starts with nothing but brick and no hazards; later worlds ease their element in
  const ramp = track === 'side' ? 30 : 15;
  const hazard = world === 1 ? clamp((index - ramp * 0.27) / ramp) : clamp(0.3 + index / ramp);
  const stone = clamp((difficulty - 0.08) / 0.3);
  return { theme: w.theme, mode: track, difficulty, hazard, stone, seed: levelSeed(world, index, track) };
}

/** A hand fix for this campaign level, if there is one (this computer's own fixes win over shipped ones). */
export function campaignFix(world: number, index: number, track: Track): Level | null {
  const seed = levelSeed(world, index, track);
  const json = loadFixes()[seed] ?? BUNDLED_FIXES[seed];
  if (!json) return null;
  const level = Level.fromJSON(json);
  level.seed = seed;
  return level;
}

export function campaignLevel(world: number, index: number, track: Track = 'side'): { level: Level; difficulty: number; fixed?: boolean } {
  const w = WORLDS[world];
  const fix = campaignFix(world, index, track);
  if (fix) return { level: fix, difficulty: w.id === 'training' ? 0 : campaignSpec(world, index, track).difficulty, fixed: true };
  if (w.id === 'training') {
    const level = TRAINING[track][index]();
    level.seed = levelSeed(world, index, track);
    return { level, difficulty: 0 };
  }
  // designed levels (docs/level-design.md); the rest of the world is generated until it's designed too
  const designed = track === 'side' ? designedLevels(w.id)[index] : undefined;
  if (designed) {
    const level = buildDesigned(designed, w.theme);
    level.seed = levelSeed(world, index, track);
    return { level, difficulty: campaignSpec(world, index, track).difficulty };
  }
  if (index === 0 && track === 'side') {
    const level = ELEMENT_INTROS[w.theme]();
    level.seed = levelSeed(world, 0, track);
    return { level, difficulty: campaignSpec(world, 0, track).difficulty };
  }
  const showcase = track === 'side' ? SHOWCASE[w.theme]?.[index - 1] : undefined;
  if (showcase) {
    const level = showcase();
    level.seed = levelSeed(world, index, track);
    return { level, difficulty: campaignSpec(world, index, track).difficulty };
  }
  const spec = campaignSpec(world, index, track);
  return { level: generate(spec), difficulty: spec.difficulty };
}

/** Where a campaign level comes from (before any hand fix). */
export function levelSource(world: number, index: number, track: Track): 'hand-built' | 'generated' {
  const w = WORLDS[world];
  if (w.id === 'training') return 'hand-built';
  if (track === 'side' && designedLevels(w.id)[index]) return 'hand-built';
  if (track === 'side' && index <= (SHOWCASE[w.theme]?.length ?? 0)) return 'hand-built';
  return 'generated';
}

export function wardenSlowFor(difficulty: number): number {
  return 1.75 - difficulty * 0.25;
}

/** How often wardens plan a full route (vs. heading straight for you). */
export function wardenSmartFor(difficulty: number): number {
  return Math.min(1, 0.35 + difficulty * 0.5);
}

export function simOptsFor(difficulty: number) {
  return { wardenSlow: wardenSlowFor(difficulty), wardenSmart: wardenSmartFor(difficulty) };
}

function clamp(v: number) {
  return Math.max(0, Math.min(1, v));
}

export function worldUnlocked(unlocked: Record<string, number>, world: number): boolean {
  const w = WORLDS[world];
  if (!w.unlockAfter || settings().devMode) return true;
  // either track counts, so an Iso level you can't crack never blocks the 2D route (or vice versa)
  return (unlocked[trackKey(world - 1, 'side')] ?? 0) >= w.unlockAfter || (unlocked[trackKey(world - 1, 'iso')] ?? 0) >= Math.ceil(w.unlockAfter / 2);
}
