// The design gate: every designed campaign level is held to its brief and to the design criteria
// in docs/level-design.md - beatable, its trick really needed, fair at the start, and not a rerun
// of the levels just before it.
import { describe, it, expect } from 'vitest';
import { T, type Theme } from '../src/core/level';
import { solve, buildGraph, reach } from '../src/core/solver';
import { Sim } from '../src/core/sim';
import { runUntil, likeness } from './helpers';
import { without, plugged, wardensTooClose } from './gate';
import { assistNotNeeded, awaitDelivery, deliveryTimeFor } from './assists';
import { autoplay } from '../src/core/bot';
import { isSolid } from '../src/core/rules';
import { DESIGNED, designedLevels } from '../src/levels';
import { buildDesigned, botTimeFor, mapShapeProblem, type Designed } from '../src/levels/design';
import { WORLDS, campaignSpec, simOptsFor } from '../src/game/campaign';

const worlds = WORLDS.map((w, wi) => ({ wi, theme: w.theme as Theme, id: w.id })).filter((w) => w.wi > 0 && designedLevels(w.id).length);
const all = worlds.flatMap(({ wi, theme, id }) =>
  designedLevels(id).map((d, index) => ({ d, index, wi, theme, label: `${id} ${index + 1} "${d.name}"`, level: buildDesigned(d, theme), difficulty: campaignSpec(wi, index, 'side').difficulty })),
);

describe('designed levels', () => {
  it('there are designed levels to check (or nothing has been designed yet)', () => {
    expect(all.length).toBe(Object.values(DESIGNED).reduce((s, cs) => s + (cs ?? []).reduce((t, c) => t + c.levels.length, 0), 0));
  });

  it('every map is a rectangle at least 28 x 16 with one runner, an exit, gold, and a full brief', () => {
    const bad: string[] = [];
    const names = new Set<string>();
    for (const { d, label, level } of all) {
      const problems: string[] = [];
      const shape = mapShapeProblem(d.rows);
      if (shape) problems.push(shape);
      if (d.rows.join('').split('P').length !== 2) problems.push('needs exactly one runner');
      if (!level.tiles.includes(T.EXIT)) problems.push('no exit');
      if (!level.goldCount()) problems.push('no gold');
      if (level.wardens.length > 6) problems.push('more than 6 wardens');
      if (names.has(d.name)) problems.push('name used twice');
      names.add(d.name);
      const b = d.brief;
      if (!b.idea || !b.start || !b.exit || !b.teaches) problems.push('brief is missing its idea, start, exit or lesson');
      if (level.wardens.length && !b.wardens) problems.push("brief doesn't say what the wardens are for");
      if (problems.length) bad.push(`${label}: ${problems.join(', ')}`);
    }
    expect(bad).toEqual([]);
  });

  it.each(all.filter((l) => !l.d.brief.scripted && !l.d.assists).map((l) => [l.label, l] as const))('%s: solvable, and needs its trick', (_, { d, level: built }) => {
    // a level built on wardens filling pits is checked with the pits filled (and proven to need them below)
    const level = d.plugs ? plugged(built, d.plugs) : built;
    expect(solve(level).reason).toBe('Solvable');
    for (const need of d.brief.needs ?? []) {
      if (need === 'dig') expect(solve(level).needsDig, 'dig').toBe(true);
      else expect(solve(without[need](level)).ok, `still solvable without ${need}`).toBe(false);
    }
  });

  it('no warden can reach the runner in the first few seconds', () => {
    const bad = all.flatMap(({ label, level }) => wardensTooClose(level).map((m) => `${label}: ${m}`));
    expect(bad).toEqual([]);
  });

  it.each(all.filter((l) => l.d.plugs).map((l) => [l.label, l] as const))('%s: the wardens fill its pits, and it needs them to', (_, { d, level, difficulty }) => {
    expect(solve(level).ok, 'solvable with the pits left open').toBe(false);
    expect(autoplay(plugged(level, d.plugs!), { maxTime: botTimeFor(level) }).reason, 'the bot, with the pits filled').toBe('won');
    // wait at the start: the hunters come for you and drop into the pits
    const sim = new Sim(level.clone(), simOptsFor(difficulty));
    const filled = () => d.plugs!.every(([x, y]) => sim.wardens.some((m) => m.alive && m.x === x && m.y === y && !m.moving));
    const wait = botTimeFor(level, 30);
    expect(runUntil(sim, filled, wait), `every pit filled by a warden within ${wait}s`).toBe(true);
    expect(sim.player.alive).toBe(true);
  }, 60_000);

  it.each(all.filter((l) => l.d.assists).map((l) => [l.label, l] as const))('%s: the wardens deliver its gold or plates, it needs them to, and it can be won', (_, { d, level, difficulty }) => {
    // 1. without the wardens' help the level can't be finished: the named gold and plates are out of reach
    expect(assistNotNeeded(level, d.assists!)).toEqual([]);
    // 2. with the runner waiting at its spot, the wardens deliver in time
    const done = awaitDelivery(level, d.assists!, { ...simOptsFor(difficulty), seed: 'a' });
    expect(done, `delivered within ${deliveryTimeFor(level)}s`).not.toBeNull();
    // the level as delivered still needs its other tricks (a delivered plate has already done its work)
    for (const need of d.brief.needs ?? []) {
      if (need === 'dig') expect(solve(done!.level).needsDig, 'dig').toBe(true);
      else if (need !== 'triggers' || !d.assists!.plates?.length) expect(solve(without[need](done!.level)).ok, `still solvable without ${need}`).toBe(false);
    }
    // 3. and it can be won: the bot plays on from the moment of delivery (a two-stage scripted playthrough)
    const won = 'abcdefghij'.split('').some((seed) => autoplay(done!.level, { wardens: true, ...simOptsFor(difficulty), seed, maxTime: botTimeFor(level) }).ok);
    expect(won, 'wins at least once in 10 runs after the delivery').toBe(true);
  }, 120_000);

  it.each(all.filter((l) => !l.d.brief.scripted && !l.d.plugs && !l.d.assists).map((l) => [l.label, l] as const))('%s: the bot beats it, with the wardens about', (_, { d, level, difficulty }) => {
    // where the order is the puzzle, the bot follows the level's reference route
    const order = d.route?.map(([x, y]) => [x, y, 0] as [number, number, number]);
    expect(autoplay(level, { maxTime: botTimeFor(level), order }).reason, 'without wardens').toBe('won');
    // a level only has to be beatable: the hardest win about one run in ten, so try up to ten
    const won = 'abcdefghij'.split('').some((seed) => autoplay(level, { wardens: true, ...simOptsFor(difficulty), seed, maxTime: botTimeFor(level), order }).ok);
    expect(won, 'wins at least once in 10 runs with wardens').toBe(true);
  }, 60_000);

  it('neighbours differ: a new idea from the last two levels, and a new shape from the last five', () => {
    const bad: string[] = [];
    for (const { theme, id } of worlds) {
      const list = designedLevels(id);
      const built = list.map((d) => buildDesigned(d, theme));
      list.forEach((d: Designed, i) => {
        for (let k = Math.max(0, i - 2); k < i; k++)
          if (list[k].brief.archetype === d.brief.archetype) bad.push(`${id} ${i + 1} "${d.name}": same idea (${d.brief.archetype}) as ${k + 1}`);
        for (let k = Math.max(0, i - 5); k < i; k++) {
          const like = likeness(built[i], built[k]);
          if (like > 0.75) bad.push(`${id} ${i + 1} "${d.name}": ${Math.round(like * 100)}% the same shape as ${k + 1} "${list[k].name}"`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('every pool is walled in and the start is safe from the off', () => {
    const bad: string[] = [];
    for (const { label, level: lv } of all) {
      for (let y = 0; y < lv.h; y++)
        for (let x = 0; x < lv.w; x++) {
          const t = lv.get(x, y, 0);
          if (t !== T.WATER && t !== T.LAVA) continue;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) {
            if (!lv.inside(x + dx, y + dy, 0)) continue;
            const n = lv.get(x + dx, y + dy, 0);
            if (n !== t && !isSolid(n) && n !== T.WATER) bad.push(`${label}: pool at ${x},${y} open toward ${dx},${dy}`);
          }
        }
      // the runner shouldn't drop or walk straight into something deadly on the first step
      const r = reach(buildGraph(lv, false), lv.idx(lv.player.x, lv.player.y, 0));
      if (!r.some((v, i) => v && i !== lv.idx(lv.player.x, lv.player.y, 0))) bad.push(`${label}: the runner can't move from the start`);
    }
    expect(bad).toEqual([]);
  });
});
