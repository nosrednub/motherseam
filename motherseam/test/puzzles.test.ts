// Puzzle levels: generated 2D levels have to ask for some thinking, and the hand-built showcase
// levels have to need the trick they're built around.
import { describe, it, expect } from 'vitest';
import { Rng } from '@games/engine';
import { T, levelFromRows, type Level } from '../src/core/level';
import { solve, puzzleStats, buildGraph, reach } from '../src/core/solver';
import { autoplay } from '../src/core/bot';
import { puzzleTarget, isoPuzzleTarget } from '../src/core/generator';
import { buildRoomLevel, ROOM_LIBRARY } from '../src/core/rooms';
import { WORLDS, campaignLevel, campaignSpec, levelSource, simOptsFor } from '../src/game/campaign';
import { SHOWCASE } from '../src/game/tutorials';
import { designedLevels } from '../src/levels';

describe('puzzle rooms', () => {
  it('every generated 2D campaign level meets the thinking target for its difficulty', () => {
    const bad: string[] = [];
    WORLDS.forEach((w, wi) => {
      if (w.id === 'training') return;
      for (let i = 0; i < w.count.side; i++) {
        if (levelSource(wi, i, 'side') !== 'generated') continue;
        const { level, difficulty } = campaignLevel(wi, i, 'side');
        const st = puzzleStats(level);
        if (st.score < puzzleTarget(difficulty)) bad.push(`${w.id} ${i + 1}: score ${st.score.toFixed(1)} < ${puzzleTarget(difficulty).toFixed(1)}`);
      }
    });
    expect(bad).toEqual([]);
  }, 120_000);

  it('a dig room never leaks: its gold always needs a dig', () => {
    const rng = new Rng('leaks');
    const flags = { crumble: true, trap: true, lava: true, water: true, fans: true };
    let built = 0;
    for (let n = 0; n < 60; n++) {
      const r = buildRoomLevel(rng, 'jungle', 0.8, flags);
      if (!r) continue;
      built++;
      const lv = r.level;
      const walk = reach(buildGraph(lv, false), lv.idx(lv.player.x, lv.player.y, 0));
      r.layout.forEach((band, b) =>
        band.forEach((name, c) => {
          if (!ROOM_LIBRARY.dig.some((d) => d.name === name)) return;
          for (let y = b * 5; y < b * 5 + 5; y++)
            for (let x = c * 7; x < c * 7 + 6; x++) if (lv.gold[lv.idx(x, y, 0)]) expect(walk[lv.idx(x, y, 0)], `${name} at ${x},${y}`).toBe(0);
        }),
      );
    }
    expect(built).toBeGreaterThan(40);
  }, 60_000);
});

describe('showcase levels', () => {
  // every element world's hand-built showcase levels, at the difficulty of the slot they were made for
  // (a world's designed chapters take those slots over; see the next test)
  const all: { world: number; index: number; level: Level; difficulty: number }[] = [];
  WORLDS.forEach((w, wi) => {
    const list = SHOWCASE[w.theme];
    if (wi === 0 || !list) return;
    list.forEach((make, i) => all.push({ world: wi, index: i + 1, level: make(), difficulty: campaignSpec(wi, i + 1, 'side').difficulty }));
  });
  const find = (name: string) => all.find((l) => l.level.name === name)!.level;
  /** The level with every tile of these kinds cleared away. */
  const without = (level: Level, ...kinds: number[]) => {
    const l = level.clone();
    for (let i = 0; i < l.tiles.length; i++) if (kinds.includes(l.tiles[i])) l.tiles[i] = T.EMPTY;
    return l;
  };

  it('every element world has three, right after its intro until its levels are designed', () => {
    for (const w of WORLDS.slice(1)) expect(SHOWCASE[w.theme]?.length, w.id).toBe(3);
    for (const { world, index, level } of all)
      if (levelSource(world, index, 'side') !== 'hand-built' || campaignLevel(world, index, 'side').level.name === level.name) continue;
      else expect(designedLevels(WORLDS[world].id).length, `${WORLDS[world].id} ${index + 1} is neither its showcase nor designed`).toBeGreaterThan(index);
  });

  it.each(all.map((l) => [l.level.name, l] as const))('%s is solvable and beaten with wardens about', (_, { level, difficulty }) => {
    expect(solve(level).ok).toBe(true);
    for (const seed of ['a', 'b', 'c']) expect(autoplay(level, { wardens: true, ...simOptsFor(difficulty), seed, maxTime: 300 }).ok, seed).toBe(true);
  }, 60_000);

  it('the digging levels can only be done by digging', () => {
    for (const name of ['Down Through the Floors', 'The Vaults', 'Flooded Vaults', 'The Cistern', 'Forge Floors', 'Furnace Vaults', 'The Spire']) {
      expect(solve(find(name)).needsDig, name).toBe(true);
      expect(puzzleStats(find(name)).digGold.length, name).toBeGreaterThanOrEqual(4);
    }
  });

  it('the rope and chain levels need their ropes and chains', () => {
    for (const name of ['Rope Drops', 'Chain Gang', 'Updraft Rope']) expect(solve(without(find(name), T.BAR)).ok, name).toBe(false);
  });

  it('the updraft levels need their fans', () => {
    for (const name of ['Updraft Ledges', 'The Spire', 'Updraft Rope']) expect(solve(without(find(name), T.FAN)).ok, name).toBe(false);
  });

  it('Pearl Diving keeps gold under water', () => {
    const level = find('Pearl Diving');
    expect(level.gold.some((g, i) => g && level.tiles[i] === T.WATER)).toBe(true);
  });
});

describe('multi-dig moves', () => {
  // each of these can only be done one way; the solver has to find it and the bot has to pull it off
  const cases: [string, string[]][] = [
    ['staircase through two layers', ['          ', ' P        ', '####@#####', '####@#####', '   $    E ', '@@@@@@@@@@']],
    ['drop into the hole and walk out the far side', ['          ', ' P        ', '@@#@@@@@@@', '@  $  E   ', '@@@@@@@@@@']],
    ['dig through into water and dive', ['  P     E ', '##########', '~~~~~~~~~@', '~~%~~~~~~@', '@@@@@@@@ @', '       E @', '@@@@@@@@@@']],
  ];
  it.each(cases)('%s', (_, rows) => {
    const level = levelFromRows(rows, 'temple', 'dig');
    expect(solve(level).ok).toBe(true);
    expect(autoplay(level, { maxTime: 60 }).ok).toBe(true);
  });
});

describe('iso dig pods', () => {
  const iso: { name: string; level: Level; difficulty: number }[] = [];
  WORLDS.forEach((w, wi) => {
    if (wi === 0) return;
    for (let i = 0; i < w.count.iso; i++) iso.push({ name: `${w.id} iso ${i + 1}`, ...campaignLevel(wi, i, 'iso') });
  });
  /** Gold in a pod: on a hanging ladder's top rung, or in the gap under a two-brick lid. */
  const podGold = (l: Level) =>
    [...l.gold].flatMap((g, i) => {
      if (!g) return [];
      const x = i % l.w, y = Math.floor(i / l.w) % l.h, z = Math.floor(i / (l.w * l.h));
      return l.get(x, y - 1, z) === T.BRICK && (l.tiles[i] === T.LADDER || l.get(x, y + 1, z) === T.LADDER) ? [i] : [];
    });

  it('every generated iso level meets the thinking target for its difficulty', () => {
    const bad = iso.filter((l) => puzzleStats(l.level).score < isoPuzzleTarget(l.difficulty)).map((l) => `${l.name}: ${puzzleStats(l.level).score.toFixed(1)} < ${isoPuzzleTarget(l.difficulty).toFixed(1)}`);
    expect(bad).toEqual([]);
  }, 120_000);

  it('pod gold always needs a dig, and both kinds of pod turn up', () => {
    let single = 0, double = 0;
    for (const { name, level } of iso) {
      const walk = reach(buildGraph(level, false), level.idx(level.player.x, level.player.y, level.player.z));
      for (const i of podGold(level)) {
        expect(walk[i], `${name} pod gold`).toBe(0);
        if (level.tiles[i] === T.LADDER) single++;
        else double++;
      }
    }
    expect(single).toBeGreaterThan(20);
    expect(double).toBeGreaterThan(0);
  }, 120_000);
});
