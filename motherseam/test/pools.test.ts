// Pools of water or lava sit in walled basins: never open to the side or underneath, where the
// water would pour out (it flows in the sim) and the pool reads as a block floating in the air.
import { describe, it, expect } from 'vitest';
import { T } from '../src/core/level';
import { isSolid } from '../src/core/rules';
import { WORLDS, campaignLevel, levelSource, TRACKS } from '../src/game/campaign';

describe('pools', () => {
  it('water and lava in generated levels always sit in a walled basin', () => {
    const bad: string[] = [];
    WORLDS.forEach((w, wi) => {
      for (const track of TRACKS)
        for (let i = 0; i < w.count[track]; i++) {
          if (levelSource(wi, i, track) !== 'generated') continue;
          const lv = campaignLevel(wi, i, track).level;
          const sides = lv.mode === 'iso' ? [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] : [[1, 0, 0], [-1, 0, 0]];
          for (let z = 0; z < lv.d; z++)
            for (let y = 0; y < lv.h; y++)
              for (let x = 0; x < lv.w; x++) {
                const t = lv.get(x, y, z);
                // iso lava gaps in a walkway are crossed on a chain: a step in the path, not a pool
                if (t !== T.WATER && (t !== T.LAVA || lv.mode === 'iso')) continue;
                for (const [dx, dy, dz] of [...sides, [0, 1, 0]]) {
                  if (!lv.inside(x + dx, y + dy, z + dz)) continue;
                  const n = lv.get(x + dx, y + dy, z + dz);
                  if (n !== t && !isSolid(n)) bad.push(`${w.id} ${track} ${i + 1}: pool at ${x},${y},${z} open toward ${dx},${dy},${dz}`);
                }
              }
        }
    });
    expect(bad).toEqual([]);
  }, 120_000);
});
