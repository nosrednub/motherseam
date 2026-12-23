// Devices: bombs, triggers and phase blocks, alcoves.
import { describe, it, expect } from 'vitest';
import { T, BOMB, ITEM, POWER, levelFromRows } from '../src/core/level';
import { Sim, BOMB_FUSE, HOLE_TIME, LEVER_TIME } from '../src/core/sim';
import { solve } from '../src/core/solver';
import { autoplay } from '../src/core/bot';
import { campaignLevel, WORLDS } from '../src/game/campaign';
import { run, runUntil, walkTo, at } from './helpers';

const lvl = (rows: string[], opts: Parameters<typeof levelFromRows>[3] = {}) => levelFromRows(rows, 'foundry', 'test', opts);

describe('bombs', () => {
  it('runs over a pickup, drops the bomb in front, and an X bomb blasts two bricks each way', () => {
    const sim = new Sim(lvl(['            ', ' P          ', '@@@@@@@@@@@@'], { items: { '2,1': BOMB.X } }));
    // put a little brick wall in the bomb's row to blow up, with stone further out
    for (const x of [6, 7, 8]) sim.lv.set(x, 1, 0, T.BRICK);
    sim.lv.set(9, 1, 0, T.STONE);
    walkTo(sim, 2);
    expect(sim.inventory[BOMB.X]).toBe(1);
    walkTo(sim, 3);
    run(sim, 0.05, { dirs: [], digLeft: false, digRight: false, bomb: true });
    expect(sim.bombs).toHaveLength(1);
    expect(at(sim.bombs[0] as never)).toEqual([4, 1, 0]);
    walkTo(sim, 0);
    run(sim, BOMB_FUSE);
    // blast from x=4 reaches x=2..6: brick at 6 is gone (regrows), 7 survives (out of range)
    expect(sim.lv.get(6, 1, 0)).toBe(T.HOLE);
    expect(sim.lv.get(7, 1, 0)).toBe(T.BRICK);
    run(sim, HOLE_TIME + 0.2);
    expect(sim.lv.get(6, 1, 0)).toBe(T.BRICK);
  });

  it('undiggable blocks stop a blast; powder kegs make it longer', () => {
    const sim = new Sim(lvl(['            ', '            ', '@@@@@@@@@@@@']));
    sim.lv.set(7, 1, 0, T.STONE);
    sim.lv.set(8, 1, 0, T.BRICK);
    const cells = sim.blastCells({ x: 5, y: 1, z: 0, type: BOMB.X });
    expect(cells).not.toContain(sim.lv.idx(8, 1, 0)); // behind the stone
    sim.kegs = 2;
    expect(sim.blastCells({ x: 5, y: 1, z: 0, type: BOMB.X })).toContain(sim.lv.idx(1, 1, 0)); // 4 cells out
  });

  it('a Y bomb blasts straight down through the floor', () => {
    const sim = new Sim(lvl(['          ', '          ', '##########', '##########', '          ', '@@@@@@@@@@']));
    sim.bombs.push({ x: 5, y: 1, z: 0, type: BOMB.Y, fuse: 0.01, fallT: 0, armed: false, channel: 0 });
    run(sim, 0.05);
    expect(sim.lv.get(5, 2, 0)).toBe(T.HOLE);
    expect(sim.lv.get(5, 3, 0)).toBe(T.HOLE);
    expect(sim.lv.get(4, 2, 0)).toBe(T.BRICK);
  });

  it('blasts kill wardens (and you), and set off other bombs', () => {
    const sim = new Sim(lvl(['            ', ' P       M  ', '@@@@@@@@@@@@']));
    sim.wardens[0].wait = 99;
    sim.bombs.push({ x: 7, y: 1, z: 0, type: BOMB.X, fuse: 0.01, fallT: 0, armed: false, channel: 0 });
    sim.bombs.push({ x: 5, y: 1, z: 0, type: BOMB.X, fuse: 99, fallT: 0, armed: true, channel: 0 });
    const ev = run(sim, 0.4);
    expect(ev.filter((e) => e.type === 'boom')).toHaveLength(2); // chain reaction
    expect(sim.wardens[0].alive).toBe(false);
    expect(sim.player.alive).toBe(true); // x=1 is out of the second blast's reach (3..7)
  });

  it('a trip wire sets off the bombs wired to it', () => {
    const sim = new Sim(lvl(['            ', ' P          ', '@@@@t@@@@@@@'], { armed: [{ x: 9, y: 1, z: 0, type: BOMB.X, channel: 0 }] }));
    run(sim, 1);
    expect(sim.bombs).toHaveLength(1);
    const ev = run(sim, 1.5, { dirs: ['right'], digLeft: false, digRight: false });
    expect(ev.some((e) => e.type === 'boom')).toBe(true);
  });
});

describe('triggers', () => {
  // a gap in the floor with ghost blocks (channel 0) and a lever at the near end
  const bridge = () => lvl(['            ', 'KP       $ E', '@@@gggg@@@@@', '            ', '@@@@@@@@@@@@']);

  it('a lever phases in its blocks for a while, then they vanish again', () => {
    const sim = new Sim(bridge());
    sim.player.fdx = -1;
    run(sim, 0.1, { dirs: [], digLeft: false, digRight: false, use: true });
    expect(sim.lv.get(4, 2, 0)).toBe(T.PHASE_ON);
    run(sim, 0.2, { dirs: [], digLeft: false, digRight: false, use: true }); // can't interrupt a running lever
    expect(sim.lv.get(4, 2, 0)).toBe(T.PHASE_ON);
    run(sim, LEVER_TIME);
    expect(sim.lv.get(4, 2, 0)).toBe(T.PHASE_OFF);
  });

  it('the solver and the bot both know to pull the lever to cross', () => {
    const lv = bridge();
    expect(solve(lv).ok).toBe(true);
    expect(autoplay(lv).ok).toBe(true);
  });

  it('a switch toggles for good; a plate fires once and stays', () => {
    const sim = new Sim(lvl(['            ', 'kP      T   ', '@@GG@@@@@@@@'], { channels: { '8,1': 1 } }));
    sim.player.fdx = -1;
    run(sim, 0.1, { dirs: [], digLeft: false, digRight: false, use: true });
    expect(sim.lv.get(2, 2, 0)).toBe(T.PHASE_OFF);
    run(sim, LEVER_TIME + 1);
    expect(sim.lv.get(2, 2, 0)).toBe(T.PHASE_OFF);
    run(sim, 1 / 60, { dirs: [], digLeft: false, digRight: false, use: true });
    expect(sim.lv.get(2, 2, 0)).toBe(T.PHASE_ON);
  });

  it('wardens set off plates too', () => {
    const sim = new Sim(lvl(['            ', '  M      P  ', '@@@@T@@@@@@@', '      G     ', '@@@@@@@@@@@@']));
    const ev = run(sim, 3);
    expect(ev.some((e) => e.type === 'trigger' && e.cause === 'warden')).toBe(true);
    expect(sim.lv.get(6, 3, 0)).toBe(T.PHASE_OFF);
  });

  it('a block phasing in on top of you is fatal', () => {
    const sim = new Sim(lvl(['            ', 'kP g       ', '@@@@@@@@@@@@']));
    walkTo(sim, 3);
    sim.player.fdx = -1;
    // stand inside the ghost block's cell and have someone flip the switch
    const ev = run(sim, 0.1);
    sim.channels[0] = true;
    (sim as unknown as { applyPhase(ch: number): void }).applyPhase(0);
    expect(sim.player.alive).toBe(false);
    void ev;
  });
});

describe('alcoves', () => {
  it('wardens walk right past you while you hide', () => {
    const sim = new Sim(lvl(['  @@@       ', ' M O    P   ', '@@@@@@@@@@@@']), { wardenSmart: 1 });
    walkTo(sim, 3, 3);
    expect(sim.lv.get(sim.player.x, sim.player.y, 0)).toBe(T.HIDE);
    run(sim, 8, {}, (s) => expect(s.player.alive).toBe(true));
    expect(sim.playerHidden()).toBe(true);
  });
});

describe('pickups', () => {
  it('a red pickup gives five bombs; a powder keg stretches blasts', () => {
    const sim = new Sim(lvl(['          ', ' P        ', '@@@@@@@@@@'], { items: { '2,1': BOMB.CROSS | ITEM.PACK, '3,1': ITEM.POWDER_KEG } }));
    walkTo(sim, 3);
    expect(sim.inventory[BOMB.CROSS]).toBe(5);
    expect(sim.kegs).toBe(1);
  });
});

describe('bomb tutorial', () => {
  it('"Bombs Away" can be finished by grabbing the Y bomb and blasting through the floor', () => {
    const index = Array.from({ length: WORLDS[0].count.side }, (_, i) => i).find((i) => campaignLevel(0, i, 'side').level.name === 'Bombs Away')!;
    const { level } = campaignLevel(0, index, 'side');
    expect(level.name).toBe('Bombs Away');
    const sim = new Sim(level);
    walkTo(sim, 8); // picks up the bomb on the way
    expect(sim.inventory[BOMB.Y]).toBe(1);
    run(sim, 0.05, { dirs: [], digLeft: false, digRight: false, bomb: true });
    walkTo(sim, 6); // out of the blast column
    run(sim, BOMB_FUSE + 0.2);
    expect(sim.lv.get(9, 3, 0)).toBe(T.HOLE);
    walkTo(sim, 9);
    run(sim, 1);
    expect(sim.player.y).toBe(6);
    for (const x of [3, 8, 14, 18]) walkTo(sim, x, 4);
    expect(sim.status).toBe('won');
  });
});

describe('power-ups', () => {
  const corridor = (item: number, warden = '         M  ') => lvl(['            ', ` P${warden.slice(2)}`, '@@@@@@@@@@@@'], { items: { '2,1': item } });
  const fire = (sim: Sim) => run(sim, 1 / 60, { dirs: [], digLeft: false, digRight: false, use: true });

  it('an Extra Life is collected automatically for an extra life', () => {
    const sim = new Sim(corridor(POWER.LIFE, '            '));
    const ev = run(sim, 0.5, { dirs: ['right'], digLeft: false, digRight: false });
    expect(sim.extraLives).toBe(1);
    expect(ev.some((e) => e.type === 'extraLife')).toBe(true);
  });

  it('Ghostlight: wardens pass through you', () => {
    const sim = new Sim(corridor(POWER.GHOSTLIGHT));
    walkTo(sim, 2);
    expect(sim.power).toBe(POWER.GHOSTLIGHT);
    fire(sim);
    run(sim, 5, {}, (s) => expect(s.player.alive).toBe(true));
  });

  it('Boulder: wardens that touch you are destroyed', () => {
    const sim = new Sim(corridor(POWER.BOULDER));
    walkTo(sim, 2);
    fire(sim);
    const ev = run(sim, 5);
    expect(sim.player.alive).toBe(true);
    expect(ev.some((e) => e.type === 'wardenDie' && e.cause === 'ball')).toBe(true);
  });

  it('Brickskin: you become a brick until you press a run key', () => {
    const sim = new Sim(corridor(POWER.BRICKSKIN));
    walkTo(sim, 2);
    fire(sim);
    run(sim, 3, {}, (s) => expect(s.player.alive).toBe(true));
    run(sim, 0.5, { dirs: ['left'], digLeft: false, digRight: false });
    expect(sim.powerT).toBe(0);
  });

  it('Warden Mask: wardens take you for one of their own', () => {
    const sim = new Sim(corridor(POWER.MASK));
    walkTo(sim, 2);
    fire(sim);
    expect(sim.playerUnseen()).toBe(true);
    run(sim, 4, {}, (s) => expect(s.player.alive).toBe(true));
  });

  it('Tread Mines: three mines that kill whatever runs into them (once you step off)', () => {
    const sim = new Sim(corridor(POWER.TREAD_MINE, '            '));
    walkTo(sim, 4);
    expect(sim.minesLeft).toBe(3);
    fire(sim);
    expect(sim.mines).toHaveLength(1);
    expect(sim.minesLeft).toBe(2);
    walkTo(sim, 6);
    expect(sim.mines[0].armed).toBe(true);
    const ev = run(sim, 1, { dirs: ['left'], digLeft: false, digRight: false });
    expect(ev.some((e) => e.type === 'mine')).toBe(true);
    expect(sim.player.alive).toBe(false);
  });

  it('Plunger: bombs wait armed until you press Use, then all go off', () => {
    const sim = new Sim(corridor(POWER.PLUNGER, '            '));
    sim.inventory[BOMB.X] = 2;
    sim.activeBomb = BOMB.X;
    walkTo(sim, 3);
    run(sim, 0.3, { dirs: [], digLeft: false, digRight: false, bomb: true });
    walkTo(sim, 7);
    run(sim, 0.3, { dirs: [], digLeft: false, digRight: false, bomb: true });
    walkTo(sim, 10);
    run(sim, BOMB_FUSE + 1);
    expect(sim.bombs.filter((b) => b.armed)).toHaveLength(2);
    const ev = run(sim, 0.4, { dirs: [], digLeft: false, digRight: false, use: true });
    expect(ev.filter((e) => e.type === 'boom')).toHaveLength(2);
  });

  it('Fool\'s Gold: a fake gold piece freezes whoever runs into it', () => {
    const sim = new Sim(corridor(POWER.FOOLS_GOLD));
    walkTo(sim, 2);
    sim.player.fdx = 1;
    fire(sim);
    expect(sim.decoys).toHaveLength(1);
    walkTo(sim, 0);
    const ev = run(sim, 6);
    expect(ev.some((e) => e.type === 'freeze')).toBe(true);
  });

  it('G drops the power-up you hold, or swaps it for one on the floor', () => {
    const sim = new Sim(lvl(['            ', ' P          ', '@@@@@@@@@@@@'], { items: { '2,1': POWER.GHOSTLIGHT, '4,1': POWER.MASK } }));
    walkTo(sim, 4);
    expect(sim.power).toBe(POWER.GHOSTLIGHT); // hands full: the mask stays put
    run(sim, 1 / 60, { dirs: [], digLeft: false, digRight: false, pickup: true });
    expect(sim.power).toBe(POWER.MASK);
    expect(sim.lv.items[sim.lv.idx(4, 1, 0)]).toBe(POWER.GHOSTLIGHT);
  });
});
