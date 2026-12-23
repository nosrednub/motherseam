// The iso vault gate: every designed vault is held to the same bar as a 2D designed level (designed.test.ts)
// - beatable, its trick really needed, fair at the start, every ladder climbable, not a rerun of the vaults
// just before it - and its place in the adventure has to make sense: unique ids, and rewards that fit the kind.
import { describe, it, expect } from 'vitest';
import { T, type Level } from '../src/core/level';
import { solve } from '../src/core/solver';
import { Sim } from '../src/core/sim';
import { autoplay } from '../src/core/bot';
import { isSolid } from '../src/core/rules';
import { designedLevels } from '../src/levels';
import { REALMS, REALM_RELIC, VAULTS, allVaults, buildVault, prizeName, vaultShapeProblem } from '../src/levels/iso';
import { BANDED_REALMS, measureRealm, vaultBotTime, vaultSimOpts } from '../src/levels/iso/curve';
import { WORLDS } from '../src/game/campaign';
import { runUntil } from './helpers';
import { without, plugged, wardensTooClose, ladderProblems } from './gate';
import { assistNotNeeded, awaitDelivery } from './assists';

const all = REALMS.flatMap((realm) =>
  VAULTS[realm].map((v, index) => ({ v, realm, index, label: `${realm} ${index + 1} ${v.id} "${v.name}"`, level: buildVault(v), opts: vaultSimOpts(realm, index) })),
);

/** How alike two vaults' solid shapes are (0 = nothing shared, 1 = the same); vaults of different sizes differ. */
function likeness3d(a: Level, b: Level): number {
  if (a.w !== b.w || a.h !== b.h || a.d !== b.d) return 0;
  let both = 0, either = 0;
  for (let i = 0; i < a.tiles.length; i++) {
    const sa = isSolid(a.tiles[i]), sb = isSolid(b.tiles[i]);
    if (sa && sb) both++;
    if (sa || sb) either++;
  }
  return either ? both / either : 1;
}

describe('iso vaults', () => {
  it('there are vaults to check', () => {
    expect(all.length).toBe(allVaults().length);
    expect(all.length).toBeGreaterThan(0);
  });

  it('every vault is a sound iso map with one runner, an exit, gold, and a full brief', () => {
    const bad: string[] = [];
    const names = new Set(WORLDS.flatMap((w) => designedLevels(w.id).map((d) => d.name)));
    for (const { v, label, level } of all) {
      const problems: string[] = [];
      const shape = vaultShapeProblem(v.layers);
      if (shape) problems.push(shape);
      if (v.layers.flat().join('').split('P').length !== 2) problems.push('needs exactly one runner');
      if (level.mode !== 'iso') problems.push('not an iso level');
      if (!level.tiles.includes(T.EXIT)) problems.push('no exit');
      if (!level.goldCount()) problems.push('no gold');
      if (level.wardens.length > 6) problems.push('more than 6 wardens');
      if (names.has(v.name)) problems.push('name used twice (vaults and 2D levels share one list)');
      names.add(v.name);
      const b = v.brief;
      if (!b.idea || !b.start || !b.exit || !b.teaches) problems.push('brief is missing its idea, start, exit or lesson');
      if (level.wardens.length && !b.wardens) problems.push("brief doesn't say what the wardens are for");
      if (problems.length) bad.push(`${label}: ${problems.join(', ')}`);
    }
    expect(bad).toEqual([]);
  });

  it('ids are unique, and every reward fits its kind', () => {
    const bad: string[] = [];
    const ids = new Set<string>();
    const keys = new Map<string, string>();
    for (const { v, realm, label } of all) {
      if (ids.has(v.id)) bad.push(`${label}: id used twice`);
      ids.add(v.id);
      if (v.realm !== realm) bad.push(`${label}: listed under ${realm} but says ${v.realm}`);
      const r = v.reward;
      if (v.kind === 'key' && !(r && 'key' in r)) bad.push(`${label}: a key vault must give a key`);
      if (v.kind === 'core' && !(r && 'relic' in r && r.relic === REALM_RELIC[realm])) bad.push(`${label}: the core must give ${REALM_RELIC[realm]}`);
      if (v.kind === 'main' && r) bad.push(`${label}: main vaults give no reward (this gives ${prizeName(r)})`);
      if (v.kind === 'side' && r && !('treasure' in r)) bad.push(`${label}: a side vault may only give a treasure (this gives ${prizeName(r)})`);
      if (v.kind !== 'side' && r && 'treasure' in r) bad.push(`${label}: only side vaults give treasures`);
      // the core is behind its realm's key gate: you clear a key vault on the way to it
      if (v.kind === 'core' && !(v.requires ?? []).some((p) => 'key' in p && VAULTS[realm].some((k) => k.kind === 'key' && k.reward && 'key' in k.reward && k.reward.key === p.key)))
        bad.push(`${label}: the core must require a key that one of its realm's key vaults gives`);
      if (r && 'key' in r) {
        if (keys.has(r.key)) bad.push(`${label}: key ${r.key} is also given by ${keys.get(r.key)}`);
        keys.set(r.key, v.id);
      }
    }
    for (const realm of REALMS) if (VAULTS[realm].filter((v) => v.kind === 'core').length > 1) bad.push(`${realm}: more than one core vault`);
    // what a door requires has to be something the adventure can give
    const relics = new Set(Object.values(REALM_RELIC));
    for (const { v, label } of all)
      for (const p of v.requires ?? []) {
        if ('key' in p && !keys.has(p.key)) bad.push(`${label}: requires key ${p.key}, which no vault gives`);
        if ('relic' in p && !relics.has(p.relic)) bad.push(`${label}: requires an unknown relic ${p.relic}`);
        if ('key' in p && keys.get(p.key) === v.id) bad.push(`${label}: requires its own key`);
      }
    expect(bad).toEqual([]);
  });

  it.each(all.filter((l) => !l.v.assists).map((l) => [l.label, l] as const))('%s: solvable, and needs its trick', (_, { v, level: built }) => {
    // a vault built on wardens filling pits is checked with the pits filled (and proven to need them below)
    const level = v.plugs ? plugged(built, v.plugs) : built;
    expect(solve(level).reason).toBe('Solvable');
    for (const need of v.brief.needs ?? []) {
      if (need === 'dig') expect(solve(level).needsDig, 'dig').toBe(true);
      else expect(solve(without[need](level)).ok, `still solvable without ${need}`).toBe(false);
    }
  });

  it('no warden can reach the runner in the first few seconds', () => {
    const bad = all.flatMap(({ label, level }) => wardensTooClose(level).map((m) => `${label}: ${m}`));
    expect(bad).toEqual([]);
  });

  it('every ladder can be climbed', () => {
    const bad = all.flatMap(({ label, level }) => ladderProblems(level).map((m) => `${label}: ${m}`));
    expect(bad).toEqual([]);
  }, 60_000);

  it.each(all.filter((l) => l.v.plugs).map((l) => [l.label, l] as const))('%s: the wardens fill its pits, and it needs them to', (_, { v, level, opts }) => {
    expect(solve(level).ok, 'solvable with the pits left open').toBe(false);
    expect(autoplay(plugged(level, v.plugs!), { maxTime: vaultBotTime(level) }).reason, 'the bot, with the pits filled').toBe('won');
    const sim = new Sim(level.clone(), opts);
    const filled = () => v.plugs!.every(([x, y, z]) => sim.wardens.some((m) => m.alive && m.x === x && m.y === y && m.z === z && !m.moving));
    expect(runUntil(sim, filled, 30), 'every pit filled by a warden within 30s').toBe(true);
    expect(sim.player.alive).toBe(true);
  }, 60_000);

  it.each(all.filter((l) => l.v.assists).map((l) => [l.label, l] as const))('%s: the wardens deliver, it needs them to, and it can be won', (_, { v, level, opts }) => {
    expect(assistNotNeeded(level, v.assists!)).toEqual([]);
    const done = awaitDelivery(level, v.assists!, { ...opts, seed: 'a' });
    expect(done, 'delivered').not.toBeNull();
    const won = 'abcdefghij'.split('').some((seed) => autoplay(done!.level, { wardens: true, ...opts, seed, maxTime: vaultBotTime(level) }).ok);
    expect(won, 'wins at least once in 10 runs after the delivery').toBe(true);
  }, 120_000);

  it.each(all.filter((l) => !l.v.plugs && !l.v.assists).map((l) => [l.label, l] as const))('%s: the bot beats it, with the wardens about', (_, { v, level, opts }) => {
    const order = v.route?.map(([x, y, z]) => [x, y, z] as [number, number, number]);
    const maxTime = vaultBotTime(level);
    expect(autoplay(level, { maxTime, order }).reason, 'without wardens').toBe('won');
    // a vault only has to be beatable: the hardest win about one run in ten, so try up to ten
    const won = 'abcdefghij'.split('').some((seed) => autoplay(level, { wardens: true, ...opts, seed, maxTime, order }).ok);
    expect(won, 'wins at least once in 10 runs with wardens').toBe(true);
  }, 60_000);

  it('neighbours differ: a new idea from the last two vaults, and a new shape from the last five', () => {
    const bad: string[] = [];
    for (const realm of REALMS) {
      const list = all.filter((l) => l.realm === realm);
      list.forEach((l, i) => {
        for (let k = Math.max(0, i - 2); k < i; k++)
          if (list[k].v.brief.archetype === l.v.brief.archetype) bad.push(`${l.label}: same idea (${l.v.brief.archetype}) as ${list[k].v.id}`);
        for (let k = Math.max(0, i - 5); k < i; k++) {
          const like = likeness3d(l.level, list[k].level);
          if (like > 0.75) bad.push(`${l.label}: ${Math.round(like * 100)}% the same shape as ${list[k].v.id}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it.each(BANDED_REALMS)('%s: each kind of vault plays in its band', (realm) => {
    const report = measureRealm(realm);
    const line = (k: (typeof report)[number]) => `${k.kind} ${Math.round(k.rate * 100)}% (band ${Math.round(k.band[0] * 100)}-${Math.round(k.band[1] * 100)}%): ${k.vaults.map((v) => `${v.id} ${v.wins ?? '-'}`).join(', ')}`;
    const bad = report.filter((k) => !isNaN(k.rate) && (k.rate < k.band[0] - 1e-9 || k.rate > k.band[1] + 1e-9)).map(line);
    expect(bad, report.map(line).join('\n')).toEqual([]);
    // every kind a realm needs is there to be measured
    for (const kind of ['main', 'key', 'core'] as const) expect(report.find((k) => k.kind === kind)!.vaults.length, kind).toBeGreaterThan(0);
  }, 300_000);
});
