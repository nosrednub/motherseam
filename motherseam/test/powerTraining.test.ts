// The power-up lessons in the Training Grounds: each one is beaten by using its power-up,
// and (where it's meant to be the only way) walking in without it gets you killed.
import { describe, it, expect } from 'vitest';
import { BOMB, POWER, type Level } from '../src/core/level';
import { Sim } from '../src/core/sim';
import { campaignLevel, simOptsFor, WORLDS } from '../src/game/campaign';
import { SCRIPTED_PUZZLES } from '../src/game/tutorials';
import { run, runUntil, walkTo } from './helpers';

function training(name: string): Level {
  for (let i = 0; i < WORLDS[0].count.side; i++) {
    const { level } = campaignLevel(0, i, 'side');
    if (level.name === name) return level;
  }
  throw new Error(`no training level "${name}"`);
}

const play = (name: string) => new Sim(training(name), simOptsFor(0));
const use = (sim: Sim) => run(sim, 1 / 60, { use: true });
const idle = (sim: Sim, until: (s: Sim) => boolean, max = 8) => runUntil(sim, (s) => until(s) || !s.player.alive, max);

/** Walk through a list of columns; stops early if the runner dies. */
function walkPath(sim: Sim, ...xs: number[]) {
  for (const x of xs) if (!walkTo(sim, x, 6) || !sim.player.alive) return;
}

/** Walk straight for the exit without touching the power-up's Use key. */
function walkIn(name: string): Sim {
  const sim = play(name);
  walkPath(sim, sim.lv.w - 1);
  run(sim, 1);
  return sim;
}

describe('power-up training', () => {
  it('every lesson is in the Training Grounds and marked as a scripted puzzle', () => {
    for (const name of ['Ghostlight', 'Brickskin', 'Warden Mask', 'Boulder', 'Tread Mines', 'Fool\'s Gold', 'Plunger']) {
      expect(training(name).hint).toMatch(/\{use\}/);
      expect(SCRIPTED_PUZZLES.has(name)).toBe(true);
    }
  });

  it.each(['Ghostlight', 'Brickskin', 'Warden Mask', 'Boulder', 'Tread Mines', 'Fool\'s Gold'])('%s: you cannot get past without it', (name) => {
    const sim = walkIn(name);
    expect(sim.player.alive).toBe(false);
  });

  it('Ghostlight: walk right through the warden', () => {
    const sim = play('Ghostlight');
    walkTo(sim, 3);
    expect(sim.power).toBe(POWER.GHOSTLIGHT);
    use(sim);
    walkPath(sim, 7, 17, 19);
    expect(sim.status).toBe('won');
  });

  it('Brickskin: let the warden walk past the brick, then run', () => {
    const sim = play('Brickskin');
    walkTo(sim, 8);
    expect(sim.power).toBe(POWER.BRICKSKIN);
    idle(sim, (s) => s.wardens[0].x <= 10);
    use(sim);
    idle(sim, (s) => s.wardens[0].x <= 4);
    expect(sim.player.alive).toBe(true);
    walkPath(sim, 18, 19);
    expect(sim.status).toBe('won');
  });

  it('Warden Mask: walk through the crowd', () => {
    const sim = play('Warden Mask');
    walkTo(sim, 2);
    use(sim);
    walkPath(sim, 19);
    expect(sim.status).toBe('won');
  });

  it('Boulder: the Extra Life is free, then flatten both wardens', () => {
    const sim = play('Boulder');
    walkTo(sim, 3);
    expect(sim.extraLives).toBe(1);
    use(sim);
    walkPath(sim, 17, 19);
    expect(sim.status).toBe('won');
  });

  it('Tread Mines: lay one, back off, let the warden run onto it', () => {
    const sim = play('Tread Mines');
    walkTo(sim, 3);
    use(sim);
    expect(sim.minesLeft).toBe(2);
    walkTo(sim, 2);
    let blown = false;
    runUntil(sim, () => blown || !sim.player.alive, 8, {}, () => {
      if (sim.mines.length === 0) blown = true;
    });
    expect(blown).toBe(true);
    walkPath(sim, 17, 18);
    expect(sim.status).toBe('won');
  });

  it('Fool\'s Gold: freeze the warden and walk past it', () => {
    const sim = play('Fool\'s Gold');
    walkTo(sim, 3);
    use(sim);
    expect(sim.decoys).toHaveLength(1);
    idle(sim, (s) => s.wardens[0].frozen > 0);
    expect(sim.wardens[0].frozen).toBeGreaterThan(0);
    run(sim, 0.5);
    expect([sim.wardens[0].x, sim.wardens[0].moving]).toEqual([4, false]); // frozen where it stepped on the mine
    walkPath(sim, 17, 18);
    expect(sim.status).toBe('won');
  });

  it('Plunger: set the bomb at the wall, walk away, blow it', () => {
    const sim = play('Plunger');
    walkTo(sim, 4);
    expect(sim.power).toBe(POWER.PLUNGER);
    expect(sim.inventory[BOMB.X]).toBe(1);
    walkTo(sim, 9);
    run(sim, 0.05, { bomb: true });
    walkTo(sim, 5);
    run(sim, 3);
    expect(sim.bombs).toHaveLength(1); // it waits for the plunger
    const ev = run(sim, 0.4, { use: true });
    expect(ev.some((e) => e.type === 'boom')).toBe(true);
    expect(sim.player.alive).toBe(true);
    walkPath(sim, 17, 19);
    expect(sim.status).toBe('won');
  });
});
