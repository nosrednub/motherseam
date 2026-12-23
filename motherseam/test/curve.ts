// Shared difficulty-curve measurement: the warden-aware bot plays every campaign level a few times.
import { WORLDS, TRACKS, campaignLevel, simOptsFor, type Track } from '../src/game/campaign';
import { autoplay } from '../src/core/bot';
import { SCRIPTED_PUZZLES } from '../src/game/tutorials';
import { botTimeFor } from '../src/levels/design';

export interface Band {
  world: string;
  track: Track;
  from: number;
  to: number;
  wins: number;
  runs: number;
  causes: Record<string, number>;
}

export const SEEDS = ['a', 'b', 'c'];

export function measureCurve(bandSize = 10, tracks: Track[] = TRACKS): Band[] {
  const bands: Band[] = [];
  WORLDS.forEach((w, wi) => {
    for (const track of tracks) {
      const count = w.count[track];
      const size = w.id === 'training' ? count : bandSize;
      for (let b = 0; b < count; b += size) {
        const band: Band = { world: w.id, track, from: b + 1, to: Math.min(count, b + size), wins: 0, runs: 0, causes: {} };
        for (let i = b; i < band.to; i++) {
          const { level, difficulty } = campaignLevel(wi, i, track);
          if (SCRIPTED_PUZZLES.has(level.name)) continue; // needs a bomb or power-up; covered by a scripted test
          for (const seed of SEEDS) {
            const r = autoplay(level, { wardens: true, ...simOptsFor(difficulty), seed, maxTime: botTimeFor(level) });
            band.runs++;
            if (r.ok) band.wins++;
            else {
              const c = r.reason.replace(/ at .*/, '').replace(/[0-9,]+/g, '#');
              band.causes[c] = (band.causes[c] ?? 0) + 1;
            }
          }
        }
        bands.push(band);
      }
    }
  });
  return bands;
}

export function worldRate(bands: Band[], world: string, track: Track = 'side'): number {
  const bs = bands.filter((b) => b.world === world && b.track === track);
  return bs.reduce((s, b) => s + b.wins, 0) / bs.reduce((s, b) => s + b.runs, 0);
}
