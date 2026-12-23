// Every campaign level: solvable on paper, beaten for real by the autoplay bot,
// every sampled brick digs and refills, and every ladder can be climbed without falling.
import { describe, it, expect } from 'vitest';
import { Rng } from '@games/engine';
import { T, type Level } from '../src/core/level';
import { solve } from '../src/core/solver';
import { autoplay } from '../src/core/bot';
import { Sim, HOLE_TIME } from '../src/core/sim';
import { S, support } from '../src/core/rules';
import { WORLDS, TRACKS, campaignLevel } from '../src/game/campaign';
import { SCRIPTED_PUZZLES } from '../src/game/tutorials';
import { DESIGNED } from '../src/levels';
import { place, run } from './helpers';
import { ladderProblems } from './gate';

// bomb puzzles need a bomb the solver and bot don't model; devices.test.ts plays those by script.
// Designed levels whose pits are filled by wardens, or that need a warden to bring gold or step on a plate,
// are proven in designed.test.ts instead.
const WARDEN_PLUGGED = new Set(Object.values(DESIGNED).flatMap((cs) => cs.flatMap((c) => c.levels.filter((l) => l.plugs || l.assists).map((l) => l.name))));
/** Designed levels whose gold has to be taken in a set order: the bot follows their reference route. */
const ROUTES = new Map(Object.values(DESIGNED).flatMap((cs) => cs.flatMap((c) => c.levels.filter((l) => l.route).map((l) => [l.name, l.route!.map(([x, y]) => [x, y, 0] as [number, number, number])] as const))));
const levels: { name: string; level: Level }[] = [];
WORLDS.forEach((w, wi) => {
  for (const track of TRACKS)
    for (let i = 0; i < w.count[track]; i++) {
      const level = campaignLevel(wi, i, track).level;
      if (!SCRIPTED_PUZZLES.has(level.name) && !WARDEN_PLUGGED.has(level.name)) levels.push({ name: `${w.id} ${track} ${i + 1}`, level });
    }
});

describe('campaign wardens', () => {
  it('blue and purple wardens never stall on their tracks (no head-on deadlocks)', () => {
    const bad: string[] = [];
    for (const l of levels) {
      if (!l.level.wardens.some((m) => m.kind === 'patrol' || m.kind === 'wanderer')) continue;
      // tuck the runner into an alcove where they stand, so every warden just walks its route
      const lv = l.level.clone();
      lv.set(lv.player.x, lv.player.y, lv.player.z, T.HIDE);
      const sim = new Sim(lv, { wardenSlow: 1.5 });
      const still = new Map<number, number>();
      run(sim, 25, {}, (s, t) => {
        for (const m of s.wardens) {
          if (!m.alive || m.trapped > 0 || m.moving || !s.playerHidden()) {
            still.set(m.id, t);
            continue;
          }
          if (t - (still.get(m.id) ?? 0) > 4 && !bad.some((b) => b.startsWith(l.name))) bad.push(`${l.name}: ${m.wardenKind} warden stuck at ${m.x},${m.y},${m.z}`);
        }
      });
    }
    expect(bad).toEqual([]);
  }, 300_000);
});

describe('campaign levels', () => {
  it('every level passes the solver', () => {
    const bad = levels.filter((l) => !solve(l.level).ok).map((l) => `${l.name}: ${solve(l.level).reason}`);
    expect(bad).toEqual([]);
  });

  it('the autoplay bot beats every level in the real simulation', () => {
    const bad: string[] = [];
    const awkward: string[] = [];
    for (const l of levels) {
      const r = autoplay(l.level, { order: ROUTES.get(l.level.name) });
      if (!r.ok) bad.push(`${l.name} (${l.level.mode}): ${r.reason}`);
      if (r.ambiguous.length) awkward.push(`${l.name}: ${r.ambiguous[0]}`);
    }
    if (awkward.length) console.warn(`controls couldn't express ${awkward.length} moves:\n${awkward.slice(0, 15).join('\n')}`);
    expect(bad).toEqual([]);
  }, 600_000);

  it('bricks dig and refill wherever the runner can stand next to them', () => {
    const bad: string[] = [];
    for (const l of levels) {
      const lv = l.level;
      const rng = new Rng(l.name);
      const spots: [number, number, number, number, number][] = [];
      for (let z = 0; z < lv.d; z++)
        for (let y = 1; y < lv.h; y++)
          for (let x = 0; x < lv.w; x++) {
            if (lv.get(x, y, z) !== T.BRICK) continue;
            for (const [dx, dz] of lv.mode === 'iso' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
              const sx = x - dx, sz = z - dz;
              if (!lv.inside(sx, y - 1, sz) || lv.get(x, y - 1, z) !== T.EMPTY || lv.get(sx, y - 1, sz) !== T.EMPTY) continue;
              spots.push([x, y, z, dx, dz]);
            }
          }
      for (const [x, y, z, dx, dz] of rng.shuffle(spots).slice(0, 12)) {
        const test = lv.clone();
        test.wardens = [];
        test.player = { x: x - dx, y: y - 1, z: z - dz };
        const sim = new Sim(test);
        if (support(sim, x - dx, y - 1, z - dz) !== S.STAND) continue;
        place(sim.player, x - dx, y - 1, z - dz);
        sim.player.fdx = dx;
        sim.player.fdz = dz;
        run(sim, 0.05, dx < 0 && lv.mode === 'side' ? { digLeft: true } : { digRight: true, digLeft: lv.mode === 'iso' });
        if (sim.lv.get(x, y, z) !== T.HOLE) {
          bad.push(`${l.name}: brick ${x},${y},${z} wouldn't dig`);
          continue;
        }
        run(sim, HOLE_TIME + 0.3);
        if (!sim.player.alive) continue; // a hazard got the test runner; not a digging problem
        if (sim.lv.get(x, y, z) !== T.BRICK) bad.push(`${l.name}: brick ${x},${y},${z} didn't refill`);
      }
    }
    expect(bad).toEqual([]);
  }, 300_000);

  it('every ladder can be climbed by holding UP without falling off', () => {
    const bad = levels.flatMap((l) => ladderProblems(l.level).map((p) => `${l.name}: ${p}`));
    expect(bad).toEqual([]);
  }, 300_000);
});
