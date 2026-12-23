// Developer mode: every world opens, and a fixed campaign level replaces the generated one.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T } from '../src/core/level';
import { campaignLevel, campaignSpec, levelSeed, levelSource, worldUnlocked, WORLDS } from '../src/game/campaign';
import { saveFix, deleteFix, loadFixes } from '../src/game/store';
import { designedLevels } from '../src/levels';
import { settings } from '../src/game/settings';

// a stand-in for the browser's localStorage
const store = new Map<string, string>();
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});
afterAll(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('developer mode', () => {
  it('opens every world, and only while it is on', () => {
    const s = settings();
    const was = s.devMode;
    s.devMode = false;
    expect(worldUnlocked({}, WORLDS.length - 1)).toBe(false);
    s.devMode = true;
    for (let w = 0; w < WORLDS.length; w++) expect(worldUnlocked({}, w)).toBe(true);
    s.devMode = was;
  });

  it('a saved fix replaces the campaign level, and reverting brings the original back', () => {
    const original = campaignLevel(2, 6, 'side');
    expect(original.fixed).toBeFalsy();
    const edited = original.level.clone();
    edited.set(0, 0, 0, T.STONE);
    edited.name = 'Fixed by hand';
    saveFix(levelSeed(2, 6, 'side'), edited.toJSON());
    expect(Object.keys(loadFixes())).toEqual(['water-7']);

    const fixed = campaignLevel(2, 6, 'side');
    expect(fixed.fixed).toBe(true);
    expect(fixed.level.name).toBe('Fixed by hand');
    expect(fixed.level.get(0, 0, 0)).toBe(T.STONE);
    expect(fixed.level.seed).toBe('water-7');
    expect(fixed.difficulty).toBe(original.difficulty); // wardens keep the speed of the level it replaces
    // other levels, and the same level on the other track, are untouched
    expect(campaignLevel(2, 6, 'iso').fixed).toBeFalsy();
    expect(campaignLevel(2, 7, 'side').fixed).toBeFalsy();

    deleteFix(levelSeed(2, 6, 'side'));
    expect(campaignLevel(2, 6, 'side').fixed).toBeFalsy();
    expect(campaignLevel(2, 6, 'side').level.name).toBe(original.level.name);
  });

  it('every world holds all of its designed levels', () => {
    for (const w of WORLDS) expect(w.count.side, w.id).toBeGreaterThanOrEqual(designedLevels(w.id).length);
  });

  it("a level's difficulty depends only on its world and place, not on how many levels the world has", () => {
    // Frost Spires (world 4), level 105: over a 105-level world, whatever extra levels the world grows
    expect(campaignSpec(4, 104, 'side').difficulty).toBeCloseTo(Math.min(1, 0.02 + ((3 + 104 / 105) / 4) * 0.95), 10);
    expect(campaignSpec(2, 50, 'side').difficulty).toBeCloseTo(0.02 + ((1 + 50 / 105) / 4) * 0.95, 10);
  });

  it('knows which levels are hand-built', () => {
    expect(levelSource(0, 3, 'iso')).toBe('hand-built'); // training
    expect(levelSource(1, 0, 'side')).toBe('hand-built'); // designed (Jungle chapter 1)
    expect(levelSource(1, 9, 'side')).toBe('hand-built');
    expect(levelSource(2, 0, 'side')).toBe('hand-built'); // designed (Sunken Temple primers)
    expect(levelSource(3, 0, 'side')).toBe('hand-built'); // designed (Fire Foundry primers)
    expect(levelSource(4, 14, 'side')).toBe('hand-built'); // designed (Frost Spires chapter 1)
    expect(levelSource(3, 106, 'side')).toBe('hand-built'); // designed (the Fire Foundry finale)
    expect(levelSource(3, 107, 'side')).toBe('generated'); // past the designed chapters
    expect(levelSource(1, 0, 'iso')).toBe('generated');
  });
});
