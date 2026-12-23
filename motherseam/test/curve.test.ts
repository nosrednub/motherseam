// Every designed world follows the difficulty curve: each chapter's bot win rate (with its wardens)
// lands in its band (src/levels/curve.ts), so the game gets harder as you go - in a sawtooth.
import { describe, it, expect } from 'vitest';
import { DESIGNED } from '../src/levels';
import { measureWorld, isSteep } from '../src/levels/curve';

const ORDER = ['earth', 'water', 'fire', 'air'];
const measured = new Map<string, ReturnType<typeof measureWorld>>();
const measure = (world: string) => measured.get(world) ?? measured.set(world, measureWorld(world)).get(world)!;

describe('difficulty curve of the designed worlds', () => {
  it.each(Object.keys(DESIGNED))('%s: every chapter in its band', (world) => {
    const report = measure(world);
    const lines = report.map((c) => `ch${c.chapter} ${c.title}: ${Math.round(c.rate * 100)}% (band ${Math.round(c.band[0] * 100)}-${Math.round(c.band[1] * 100)}%)`);
    const bad = report.filter((c) => !c.pilot && (c.rate < c.band[0] - 1e-9 || c.rate > c.band[1] + 1e-9)).map((c) => lines[c.chapter]);
    expect(bad, lines.join('\n')).toEqual([]);
  }, 600_000);

  // chapter by chapter, over the chapters both worlds have designed: a later world's chapter is never
  // easier than the same chapter of the world before it (within noise). Pairs built to different band
  // sets (one steep, one not) aren't compared: the steep bands are harder by design.
  it('each world is harder than the one before, chapter by chapter', () => {
    const bad: string[] = [];
    for (let i = 1; i < ORDER.length; i++) {
      const prev = measure(ORDER[i - 1]);
      const next = measure(ORDER[i]);
      for (let c = 0; c < Math.min(prev.length, next.length); c++)
        if (isSteep(ORDER[i - 1], c) === isSteep(ORDER[i], c) && next[c].rate > prev[c].rate + 0.05)
          bad.push(`${ORDER[i]} ch${c} ${Math.round(next[c].rate * 100)}% is easier than ${ORDER[i - 1]} ch${c} ${Math.round(prev[c].rate * 100)}%`);
    }
    expect(bad).toEqual([]);
  }, 600_000);
});
