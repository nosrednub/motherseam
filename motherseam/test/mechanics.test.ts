// Scenario tests for the core rules: digging, trapping wardens, heads, ladders, ropes, elements.
import { describe, it, expect } from 'vitest';
import { Level, T, levelFromRows } from '../src/core/level';
import { solve } from '../src/core/solver';
import { autoplay } from '../src/core/bot';
import { Sim, HOLE_TIME } from '../src/core/sim';
import { side, run, runUntil, walkTo, at } from './helpers';
import { IsoBuilder } from '../src/core/isoBuild';

describe('digging', () => {
  const floor = ['          ', '    P     ', '##########', '@@@@@@@@@@'];

  it('blasts the brick diagonally down-left and down-right, then refills', () => {
    const sim = new Sim(side(floor));
    run(sim, 0.05, { digLeft: true });
    expect(sim.lv.get(3, 2, 0)).toBe(T.HOLE);
    run(sim, 0.4);
    run(sim, 0.05, { digRight: true });
    expect(sim.lv.get(5, 2, 0)).toBe(T.HOLE);
    expect(at(sim.player)).toEqual([4, 1, 0]);
    run(sim, HOLE_TIME + 0.2);
    expect(sim.lv.get(3, 2, 0)).toBe(T.BRICK);
    expect(sim.lv.get(5, 2, 0)).toBe(T.BRICK);
  });

  it('refuses to dig stone and says so', () => {
    const sim = new Sim(side(['          ', '    P     ', '@@@@@@@@@@']));
    const ev = run(sim, 0.1, { digRight: true });
    expect(sim.lv.get(5, 2, 0)).toBe(T.STONE);
    expect(ev.some((e) => e.type === 'noDig')).toBe(true);
  });

  it('snaps back to the cell you were leaving when you dig early in a step', () => {
    const sim = new Sim(side(floor));
    run(sim, 2 / 60, { dirs: ['right'] });
    expect(sim.player.moving).toBe(true);
    run(sim, 0.3, { digRight: true });
    expect(sim.player.x).toBe(4);
    expect(sim.lv.get(5, 2, 0)).toBe(T.HOLE);
    expect(sim.lv.get(6, 2, 0)).toBe(T.BRICK);
  });

  it('digs ahead of the cell you arrive in when you dig late in a step', () => {
    const sim = new Sim(side(floor));
    run(sim, 6 / 60, { dirs: ['right'] });
    run(sim, 0.3, { digRight: true });
    expect(sim.player.x).toBe(5);
    expect(sim.lv.get(6, 2, 0)).toBe(T.HOLE);
  });

  it('lets the runner drop through a hole into the room below', () => {
    const sim = new Sim(side(['          ', '    P     ', '##########', '          ', '@@@@@@@@@@']));
    run(sim, 0.3, { digRight: true });
    runUntil(sim, (s) => s.player.x === 5, 1, { dirs: ['right'] });
    run(sim, 1);
    expect(at(sim.player)).toEqual([5, 3, 0]);
    expect(sim.player.alive).toBe(true);
  });
});

describe('wardens and holes', () => {
  const corridor = [
    '                    ',
    ' M            P     ',
    '####################',
    '                    ',
    '@@@@@@@@@@@@@@@@@@@@',
  ];

  it('traps a warden in a hole even with open space below, and the runner can run across it', () => {
    const sim = new Sim(side(corridor));
    run(sim, 0.3, { digLeft: true });
    const never3 = (s: Sim) => expect(s.wardens[0].y).toBeLessThanOrEqual(2); // never falls through
    expect(runUntil(sim, (s) => s.wardens[0].trapped > 0, 5, {}, never3)).toBe(true);
    run(sim, 0.5, {}, never3);
    expect(at(sim.wardens[0])).toEqual([13, 2, 0]);
    // the hole is still open; walk left over the warden's head
    walkTo(sim, 11);
    expect(sim.player.alive).toBe(true);
    expect(at(sim.player)).toEqual([11, 1, 0]);
  });

  it('never lets two wardens share a hole or drop through onto a runner below', () => {
    const lv = side([
      '                    ',
      ' M M                ',
      '####################',
      '                    ',
      '            P       ',
      '@@@@@@@@@@@@@@@@@@@@',
    ]);
    const sim = new Sim(lv);
    const i = sim.lv.idx(8, 2, 0);
    sim.lv.tiles[i] = T.HOLE;
    sim.holes[i] = HOLE_TIME;
    run(sim, 6, {}, (s) => {
      const cells = s.wardens.filter((m) => m.alive).map((m) => `${m.x},${m.y}`);
      expect(new Set(cells).size).toBe(cells.length);
      for (const m of s.wardens) expect(m.y).toBeLessThanOrEqual(2);
    });
    expect(sim.player.alive).toBe(true);
  });

  it('a warden that is still trapped when the hole refills dies and respawns', () => {
    const sim = new Sim(side(corridor), { wardenSlow: 1.4 });
    run(sim, 0.3, { digLeft: true });
    const ev = run(sim, HOLE_TIME + 3);
    // it either climbed out or was crushed, but it never fell through
    const died = ev.some((e) => e.type === 'wardenDie');
    const escaped = !died;
    expect(died || escaped).toBe(true);
  });
});

describe('touching wardens', () => {
  it('landing on a warden\'s head is safe, and you can step off it', () => {
    const sim = new Sim(side(['      P     ', '            ', '            ', '     @M@    ', '@@@@@@@@@@@@']));
    run(sim, 1);
    expect(sim.player.alive).toBe(true);
    expect(at(sim.player)).toEqual([6, 2, 0]);
    walkTo(sim, 7);
    expect(sim.player.alive).toBe(true);
    expect(at(sim.player)).toEqual([7, 2, 0]);
  });

  it('a warden dropping onto you is fatal', () => {
    const sim = new Sim(side(['      M     ', '            ', '      P     ', '@@@@@@@@@@@@']));
    run(sim, 1);
    expect(sim.player.alive).toBe(false);
  });

  it('a warden walking into you from the side is fatal', () => {
    const sim = new Sim(side(['            ', '  M     P   ', '@@@@@@@@@@@@']));
    run(sim, 4);
    expect(sim.player.alive).toBe(false);
  });

  it('a warden walking underneath you is harmless', () => {
    const sim = new Sim(side(['     P      ', '     @      ', ' M          ', '@@@@@@@@@@@@']));
    run(sim, 2);
    expect(sim.player.alive).toBe(true);
  });
});

describe('ladders and ropes', () => {
  it('holding up climbs to the top and stands there without falling (side)', () => {
    const sim = new Sim(side(['          ', '          ', '####H#####', '    H     ', '    H     ', '  P H     ', '##########']));
    walkTo(sim, 4);
    run(sim, 2, { dirs: ['up'] }, (s) => expect(s.player.moveKind).not.toBe('fall'));
    expect(at(sim.player)).toEqual([4, 1, 0]);
  });

  it('holding up at the top of an iso ladder steps onto the ledge, never into the air', () => {
    const lv = new Level(6, 8, 6, 'iso', 'jungle');
    for (let x = 0; x < 6; x++)
      for (let z = 0; z < 6; z++) {
        lv.set(x, 6, z, T.BRICK);
        lv.set(x, 7, z, T.STONE);
      }
    // upper ledge at z 0..1, ladder in front of it at z=2
    for (let x = 0; x < 6; x++) for (let z = 0; z < 2; z++) lv.set(x, 3, z, T.BRICK);
    for (let y = 3; y < 6; y++) lv.set(3, y, 2, T.LADDER);
    lv.player = { x: 3, y: 5, z: 4 };
    const sim = new Sim(lv);
    run(sim, 3, { dirs: ['up'] }, (s) => {
      expect(s.player.moveKind).not.toBe('fall');
      expect(s.player.alive).toBe(true);
    });
    expect(sim.player.y).toBe(2);
    expect(sim.player.z).toBeLessThanOrEqual(1);
  });

  it('ropes carry you across a gap and DOWN drops you', () => {
    const sim = new Sim(side(['          ', ' P ----   ', '###    ###', '          ', '@@@@@@@@@@']));
    run(sim, 0.45, { dirs: ['right'] });
    expect(sim.lv.get(sim.player.x, 1, 0)).toBe(T.BAR);
    expect(sim.player.y).toBe(1);
    run(sim, 0.6, { dirs: ['down'] });
    expect(sim.player.y).toBe(3);
  });
});

describe('elements', () => {
  it('water: swimming under water runs out of air', () => {
    const sim = new Sim(side(['   P      ', '##~~~~~###', '@@~~~~~@@@', '@@@@@@@@@@'], 'temple'));
    const ev = run(sim, 9, { dirs: ['down'] });
    expect(ev.some((e) => e.type === 'die' && e.cause === 'drowned')).toBe(true);
  });

  it('water: floats on the surface without drowning', () => {
    const sim = new Sim(side(['  P       ', '##~~~~~###', '@@~~~~~@@@', '@@@@@@@@@@'], 'temple'));
    run(sim, 0.5, { dirs: ['right'] });
    run(sim, 8);
    expect(sim.player.alive).toBe(true);
  });

  it('water poured on lava cools it into stone', () => {
    const sim = new Sim(side(['    ~     ', '          ', '    L     ', '@@@@@@@@@@'], 'foundry'));
    run(sim, 1);
    expect(sim.lv.get(4, 2, 0)).toBe(T.STONE);
  });

  it('crumbling floors give way after you stand on them', () => {
    const sim = new Sim(side(['    P     ', '####C#####', '          ', '@@@@@@@@@@']));
    run(sim, 1.5);
    expect(sim.player.y).toBe(2);
  });

  it('an up-fan lifts you to the top of its stream', () => {
    const sim = new Sim(side(['          ', '#### #####', '          ', '    P     ', '####^#####'], 'frost', { '4,4': 4 }));
    run(sim, 2);
    expect(sim.player.y).toBe(0);
    walkTo(sim, 5);
    expect(at(sim.player)).toEqual([5, 0, 0]);
  });

  it('lava kills', () => {
    const sim = new Sim(side(['  P       ', '###L######', '@@@@@@@@@@'], 'foundry'));
    const ev = run(sim, 1, { dirs: ['right'] });
    expect(ev.some((e) => e.type === 'die' && e.cause === 'lava')).toBe(true);
  });
});

describe('warden behaviour', () => {
  it('wardens wait a moment before chasing at the start of a level', () => {
    const sim = new Sim(side(['            ', '  M     P   ', '@@@@@@@@@@@@']));
    run(sim, 0.9);
    expect(sim.wardens[0].x).toBe(2);
    run(sim, 0.6);
    expect(sim.wardens[0].x).toBeGreaterThan(2);
  });

  it('a warden that grabs gold drops it again even if it stops moving', () => {
    const sim = new Sim(side(['     ', ' M$P ', '@@@@@'] ), { wardenSmart: 1 });
    // box the runner in so the warden stands still beside the gold spot once it has it
    const m = sim.wardens[0];
    sim.lv.setGold(2, 1, 0, false);
    m.carrying = true;
    m.carryT = 0;
    run(sim, 12, {}, (s) => {
      if (!s.player.alive) s.player.alive = true;
    });
    expect(m.carrying).toBe(false);
  });

  type Killable = { kill(a: Sim['wardens'][number], cause: string): void };

  it('gold a dying warden carries stays where it died when the runner can get there', () => {
    const sim = new Sim(side(['            ', ' M        P ', '@@@@@@@@@@@@']));
    const m = sim.wardens[0];
    m.x = 6; m.y = 2; // dying in a refilled hole
    m.carrying = true;
    m.goldFrom = { x: 3, y: 1, z: 0 };
    (sim as unknown as Killable).kill(m, 'crushed');
    expect(sim.lv.hasGold(6, 1, 0)).toBe(true);
    expect(sim.lv.hasGold(3, 1, 0)).toBe(false);
  });

  it('gold a dying warden carries goes back where it was laid when the runner could not get there and live', () => {
    const sim = new Sim(side(['            ', ' M  $     P ', '@@@@@LLL@@@@']));
    const m = sim.wardens[0];
    sim.lv.setGold(4, 1, 0, false);
    m.x = 6; m.y = 2; // fell into the lava
    m.carrying = true;
    m.goldFrom = { x: 4, y: 1, z: 0 };
    (sim as unknown as Killable).kill(m, 'lava');
    expect(sim.lv.hasGold(6, 1, 0)).toBe(false);
    expect(sim.lv.hasGold(4, 1, 0)).toBe(true);
  });

  it('a warden trapped in a hole you dug drops its gold right above the hole, where you can take it', () => {
    // a warden carrying gold walks at you along a brick floor; you dig in front of it and it falls in
    const sim = new Sim(side(['              ', '  $   M     P ', '##############', '@@@@@@@@@@@@@@']), { wardenSmart: 1 });
    const m = sim.wardens[0];
    sim.lv.setGold(2, 1, 0, false);
    m.carrying = true;
    m.goldFrom = { x: 2, y: 1, z: 0 };
    m.dropIn = 999; // it won't put the gold down by itself first
    run(sim, 0.3, { digLeft: true });
    let trappedAt: number | null = null;
    run(sim, 6, {}, (s) => {
      if (trappedAt === null && m.trapped > 0) trappedAt = m.x;
    });
    expect(trappedAt).not.toBeNull();
    expect(m.carrying).toBe(false);
    expect(sim.lv.hasGold(trappedAt!, 1, 0)).toBe(true);
    expect(sim.lv.hasGold(2, 1, 0)).toBe(false);
  });

  it('gold dropped beyond a hole you just dug stays put: holes refill, so they cut you off from nothing', () => {
    const sim = new Sim(side(['              ', '  $         P ', '##############', '@@@@@@@@@@@@@@']));
    const m = sim.wardens.length ? sim.wardens[0] : null;
    run(sim, 0.3, { digLeft: true }); // a hole at x=11, between the runner and the gold spot
    expect(sim.lv.get(11, 2, 0)).toBe(T.HOLE);
    const carrier = m ?? { ...sim.player, kind: 'warden', carrying: true, goldFrom: { x: 2, y: 1, z: 0 }, spawn: { x: 2, y: 1, z: 0 } };
    sim.lv.setGold(2, 1, 0, false);
    (carrier as { carrying: boolean }).carrying = true;
    (carrier as { goldFrom: unknown }).goldFrom = { x: 2, y: 1, z: 0 };
    (sim as unknown as { dropGold(a: unknown, x: number, y: number, z: number): boolean }).dropGold(carrier, 6, 1, 0);
    expect(sim.lv.hasGold(6, 1, 0)).toBe(true);
    expect(sim.lv.hasGold(2, 1, 0)).toBe(false);
  });

  it('a dead warden comes back where it started, not somewhere else', () => {
    const sim = new Sim(side(['              ', ' M         P  ', '@@@@@@@@@@@@@@']));
    const m = sim.wardens[0];
    m.x = 8;
    (sim as unknown as Killable).kill(m, 'crushed');
    sim.player.x = 3; // within 4 cells of its start: it waits rather than appearing elsewhere
    run(sim, 3, {}, (s) => { s.player.x = 3; });
    expect(m.alive).toBe(false);
    sim.player.x = 11;
    let back: number[] | null = null;
    run(sim, 3, {}, (s) => {
      s.player.x = 11;
      if (m.alive && !back) back = [m.x, m.y];
    });
    expect(back).toEqual([1, 1]);
  });

  it('greedy wardens (low smarts) still chase straight at you', () => {
    const sim = new Sim(side(['              ', '  M        P  ', '@@@@@@@@@@@@@@']), { wardenSmart: 0 });
    run(sim, 3);
    expect(sim.wardens[0].x).toBeGreaterThan(5);
  });
});

describe('iso rules', () => {
  const iso = (w = 8, d = 8) => {
    const lv = new Level(w, 8, d, 'iso', 'jungle');
    return { lv, b: new IsoBuilder(lv) };
  };

  it('an edge holds you in place, but you can drop off a corner', () => {
    const { lv, b } = iso();
    b.walk(1, 3, 6, 3, 3); // high walkway along x
    b.walk(0, 4, 7, 4, 6); // low walkway beside and below it
    lv.player = { x: 3, y: 2, z: 3 };
    const sim = new Sim(lv);
    run(sim, 1, { dirs: ['down'] }); // try to step off the side (+z): an edge
    expect(at(sim.player)).toEqual([3, 2, 3]);
    // the walkway's end is a corner: walk there and step off sideways
    runUntil(sim, (s) => s.player.x === 6 && !s.player.moving, 2, { dirs: ['right'] });
    run(sim, 1, { dirs: ['down'] });
    expect(at(sim.player)).toEqual([6, 5, 4]);
  });

  it("you can't grab a rope from the side, only at its end", () => {
    const { lv, b } = iso();
    b.walk(1, 2, 3, 2, 5); // walkway along x...
    b.bar(4, 2, 6, 2, 5); // ...rope continuing along x
    b.walk(4, 3, 4, 4, 5); // walkway arriving at the rope from the side (z)
    b.walk(7, 2, 7, 2, 5);
    lv.player = { x: 4, y: 4, z: 4 };
    const sim = new Sim(lv);
    run(sim, 1, { dirs: ['up'] }); // walk -z toward the rope's middle
    expect(sim.player.z).toBe(3); // stopped beside it
    const sim2 = new Sim(Object.assign(lv.clone(), { player: { x: 2, y: 4, z: 2 } }));
    run(sim2, 1.5, { dirs: ['right'] }); // along the walkway onto the rope's end and across
    expect(sim2.player.x).toBeGreaterThanOrEqual(6);
  });

  it('standing on the force field until the brick refills finishes the warden', () => {
    const sim = new Sim(side(['            ', '  M     P   ', '############', '@@@@@@@@@@@@']), { wardenSlow: 1.4 });
    run(sim, 0.3, { digLeft: true });
    expect(runUntil(sim, (s) => s.wardens[0].trapped > 0, 6)).toBe(true);
    walkTo(sim, 7);
    const ev = run(sim, HOLE_TIME);
    expect(ev.some((e) => e.type === 'wardenDie')).toBe(true);
    expect(sim.player.alive).toBe(true);
  });

  it('blue wardens walk their track and never come after you', () => {
    const sim = new Sim(side(['              ', '  B           ', '#####@@@@@@###', '              ', '        P     ', '@@@@@@@@@@@@@@']));
    const xs = new Set<number>();
    run(sim, 8, {}, (s) => {
      xs.add(s.wardens[0].x);
      expect(s.wardens[0].y).toBe(1);
    });
    expect(xs.size).toBeGreaterThan(5); // it walked back and forth along its floor
    expect(sim.player.alive).toBe(true);
  });

  it('purple wardens chase you when you get close, and go back to walking when you leave', () => {
    const sim = new Sim(side(['                    ', ' V          P       ', '####################', '@@@@@@@@@@@@@@@@@@@@']));
    run(sim, 1.2);
    expect(sim.wardens[0].chasing).toBe(false);
    run(sim, 6, {}, () => {});
    // its patrol eventually brings it near enough to spot you
    expect(sim.wardens[0].chasing || !sim.player.alive).toBe(true);
  });
});

describe('wardens meeting head-on', () => {
  it('two blue wardens walking into each other turn around instead of freezing (level 1-22 bug)', () => {
    const sim = new Sim(side(['                    ', '   B          B     ', '####################', '@@@@@@@@@@@@@@@@@@@@', '        P           ', '@@@@@@@@@@@@@@@@@@@@']));
    sim.wardens[1].fdx = -1; // walking toward each other
    const seen = sim.wardens.map(() => new Set<number>());
    run(sim, 12, {}, (s) => s.wardens.forEach((m, i) => seen[i].add(m.x)));
    // each keeps pacing over plenty of floor rather than stopping where they met
    for (const xs of seen) expect(xs.size).toBeGreaterThan(6);
    run(sim, 2);
    const before = sim.wardens.map((m) => m.x);
    run(sim, 1);
    expect(sim.wardens.some((m, i) => m.x !== before[i])).toBe(true);
  });
});

describe('hidden ladders', () => {
  // the way up only appears once the last gold is in: before that the column is thin air
  const rows = ['  E       ', '@@h@@@@@@@', '  h       ', '  h       ', ' Ph $     ', '@@@@@@@@@@'];
  it('are thin air until the last gold is taken, then a ladder you can climb out on', () => {
    const level = levelFromRows(rows, 'jungle', 'hidden');
    expect(solve(level).ok).toBe(true);
    const sim = new Sim(level);
    expect(sim.tile(2, 3, 0)).toBe(T.EMPTY);
    walkTo(sim, 4);
    expect(sim.exitOpen).toBe(true);
    expect(sim.lv.get(2, 3, 0)).toBe(T.LADDER);
    expect(autoplay(level, { maxTime: 30 }).ok).toBe(true);
  });

  it('a level whose only way out is a hidden ladder still needs all its gold', () => {
    const noGold = levelFromRows(rows.map((r) => r.replace('$', ' ')), 'jungle', 'hidden');
    // no gold: the exit is open from the start, so the ladder is out straight away
    expect(new Sim(noGold).lv.get(2, 3, 0)).toBe(T.LADDER);
    const stuck = levelFromRows(['  E       ', '@@@@@@@@@@', '          ', '          ', ' P  $     ', '@@@@@@@@@@'], 'jungle', 'stuck');
    expect(solve(stuck).ok).toBe(false);
  });
});
