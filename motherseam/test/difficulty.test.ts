// The campaign must ramp: easy enough to learn on, steadily harder, and never impossible at the end.
// "Win rate" is the warden-aware autoplay bot (a cautious, imperfect player) on its first try.
import { describe, it, expect } from 'vitest';
import { measureCurve, worldRate } from './curve';

describe('difficulty curve (2D track)', () => {
  const bands = measureCurve(10, ['side']);
  const rate = (w: string) => worldRate(bands, w);
  const report = bands.map((b) => `${b.world} ${b.track} ${b.from}-${b.to}: ${Math.round((b.wins / b.runs) * 100)}%`).join('\n');

  it('training and the first Jungle levels are very winnable', () => {
    expect(rate('training'), report).toBeGreaterThanOrEqual(0.9);
    const first = bands.find((b) => b.world === 'earth' && b.track === 'side' && b.from === 1)!;
    expect(first.wins / first.runs, report).toBeGreaterThanOrEqual(0.75);
  });

  it('every world sits in its target band', () => {
    expect(rate('earth'), report).toBeGreaterThanOrEqual(0.6);
    expect(rate('water'), report).toBeGreaterThanOrEqual(0.45);
    expect(rate('water'), report).toBeLessThanOrEqual(0.85);
    expect(rate('fire'), report).toBeGreaterThanOrEqual(0.25); // bands of 30 runs swing ~5%
    expect(rate('fire'), report).toBeLessThanOrEqual(0.7);
    expect(rate('air'), report).toBeGreaterThanOrEqual(0.2);
    expect(rate('air'), report).toBeLessThanOrEqual(0.6);
  });

  it('even the final levels get beaten some of the time', () => {
    // the last two bands together: with 105 levels a world the very last band is only five levels long
    const last = bands.filter((b) => b.world === 'air' && b.track === 'side').slice(-2);
    expect(last.reduce((s, b) => s + b.wins, 0) / last.reduce((s, b) => s + b.runs, 0), report).toBeGreaterThanOrEqual(0.1);
  });
});

// Iso levels are their own track: gentler to start, and allowed a little more noise between worlds.
describe('difficulty curve (Iso track)', () => {
  const bands = measureCurve(10, ['iso']);
  const rate = (w: string) => worldRate(bands, w, 'iso');
  const report = bands.map((b) => `${b.world} iso ${b.from}-${b.to}: ${Math.round((b.wins / b.runs) * 100)}%`).join('\n');

  it('iso training and early iso levels are very winnable', () => {
    expect(rate('training'), report).toBeGreaterThanOrEqual(0.9);
    expect(rate('earth'), report).toBeGreaterThanOrEqual(0.65);
  });

  it('later iso worlds are harder than Jungle Ruins but never hopeless', () => {
    for (const w of ['water', 'fire', 'air']) {
      expect(rate(w), report).toBeLessThanOrEqual(rate('earth') + 0.05);
      expect(rate(w), report).toBeGreaterThanOrEqual(0.2);
    }
    const last = bands.filter((b) => b.world === 'air').at(-1)!;
    expect(last.wins / last.runs, report).toBeGreaterThanOrEqual(0.1);
  });
});
