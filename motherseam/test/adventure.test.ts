// The iso adventure's engine: the overworld and its doors, the vault round trip, gates from the save,
// saving and Continue, relic perks (only with the relic), and the progression checks.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { T } from '../src/core/level';
import { Sim, BREATH_MAX, WARD_TIME } from '../src/core/sim';
import { buildGraph } from '../src/core/solver';
import { applyGates, doorAt, OverworldBuilder, type Overworld } from '../src/adventure/overworld';
import { getRealm, realmIds, FIRST_REALM } from '../src/adventure/realms';
import { getVault, vaultsIn } from '../src/adventure/vaults';
import { getCard } from '../src/adventure/story';
import { loadAdventure, newAdventure, saveAdventure, clearVault, openGate, perksFor, ADVENTURE_KEY } from '../src/adventure/save';
import { checkProgression, type VaultMeta } from './progression';
import { side, run } from './helpers';
import type { Game, Scene } from '../src/game/game';

const DT = 1 / 60;

/** A pretend browser store, fresh for each test. */
function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
}

/** Just enough of the game to run the adventure's scenes headless, with keys we hold or tap. */
function fakeGame() {
  const held = new Set<string>();
  const tapped = new Set<string>();
  const input = {
    mouse: { x: 0, y: 0, px: 0, py: 0, down: false, right: false, pressed: false, rightPressed: false, released: false, wheel: 0 },
    isDown: (...c: string[]) => c.some((k) => held.has(k)),
    wasPressed: (...c: string[]) => c.some((k) => tapped.has(k)),
    wasReleased: () => false,
    pressOrder: (...c: string[]) => (c.some((k) => held.has(k)) ? 1 : 0),
    pressedCodes: () => [...tapped],
    consume: () => {},
  };
  const game = {
    input,
    // a synth that quietly does nothing, whatever it's asked
    synth: new Proxy({ muted: true }, { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => {}) }),
    time: 0,
    scene: null as unknown as Scene,
    ui: { manual: () => {}, hover: () => false, mouseMoved: () => false, button: () => false, draw: () => {} },
    go(s: Scene) {
      this.scene = s;
    },
  };
  const step = (scene: Scene, frames = 1) => {
    for (let i = 0; i < frames; i++) {
      game.time += DT;
      scene.update(DT);
      tapped.clear();
    }
  };
  const tap = (scene: Scene, code: string) => {
    tapped.add(code);
    step(scene);
  };
  return { game: game as unknown as Game & { scene: Scene }, held, step, tap };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});

const earth = () => getRealm('earth')!;
const metas = (realm: string): VaultMeta[] => vaultsIn(realm);

describe('the overworld', () => {
  it('every realm builds, with no wardens and no gold, and its spawn on solid ground', () => {
    for (const id of realmIds()) {
      const ow = getRealm(id)!;
      expect(ow.level.mode).toBe('iso');
      expect(ow.level.wardens).toEqual([]);
      expect(ow.level.goldCount()).toBe(0);
      expect(ow.level.get(ow.spawn.x, ow.spawn.y + 1, ow.spawn.z)).not.toBe(T.EMPTY);
    }
    expect(getRealm(FIRST_REALM)).toBeDefined();
  });

  it('you can walk from the spawn to the first door, and Use takes you into its vault', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    const { OverworldScene, StoryScene } = await import('../src/scenes/adventure');
    saveAdventure({ ...newAdventure(), cards: ['opening', 'enter-earth'] });
    const { game, held, step, tap } = fakeGame();
    const ow = new OverworldScene(game);
    game.scene = ow;
    // out of the clearing onto the road, east along it, then north up the stub to the ruins and the door
    // (iso keys: right is +x, up is -z)
    /** Hold a key until the runner is well on the way into the cell, then let go and let them settle there. */
    const walk = (key: string, there: () => boolean) => {
      held.add(key);
      for (let i = 0; i < 400 && !(there() && ow.sim.player.t > 0.5); i++) step(ow);
      held.clear();
      step(ow, 30);
    };
    expect(ow.here).toEqual(earth().spawn);
    walk('ArrowDown', () => ow.here.z === 4);
    walk('ArrowRight', () => ow.here.x === 9);
    expect(ow.here).toEqual({ x: 9, y: 9, z: 4 });
    walk('ArrowUp', () => ow.here.z === 1);
    expect(doorAt(earth(), ow.here)?.vault).toBe('earth-main-1');
    // the save follows you about
    expect(loadAdventure()!.pos).toEqual({ x: 9, y: 9, z: 1 });
    tap(ow, 'Space');
    expect(game.scene).toBeInstanceOf(PlayScene);
    expect((game.scene as unknown as { ctx: { kind: string; vault: string } }).ctx).toMatchObject({ kind: 'vault', vault: 'earth-main-1' });
    void StoryScene;
  });

  it('a story trigger shows its card once, on the way past', async () => {
    const { OverworldScene, StoryScene } = await import('../src/scenes/adventure');
    // the Sky Garden demo has one on its walkway
    saveAdventure({ ...newAdventure(), realm: 'garden', pos: getRealm('garden')!.spawn, cards: [] });
    const { game, held, step } = fakeGame();
    const ow = new OverworldScene(game);
    game.scene = ow;
    held.add('ArrowRight');
    for (let i = 0; i < 300 && game.scene === ow; i++) step(ow);
    expect(game.scene).toBeInstanceOf(StoryScene);
    expect(loadAdventure()!.cards).toEqual(['garden-note']);
    // seen once, it doesn't come back
    saveAdventure({ ...loadAdventure()!, pos: getRealm('garden')!.spawn });
    const again = new OverworldScene(game);
    game.scene = again;
    held.add('ArrowRight');
    for (let i = 0; i < 40; i++) step(again);
    held.clear();
    expect(game.scene).toBe(again);
  });

  it('dying on the overworld puts you back where you last stood safely', async () => {
    const { OverworldScene } = await import('../src/scenes/adventure');
    // the sky garden's lava, before the Heat ward cools it
    const s = { ...newAdventure(), realm: 'garden', pos: { x: 4, y: 2, z: 2 }, cards: ['garden-note'] };
    saveAdventure(s);
    const { game, held, step } = fakeGame();
    const ow = new OverworldScene(game);
    game.scene = ow;
    expect(ow.here).toEqual({ x: 4, y: 2, z: 2 });
    held.add('ArrowRight');
    for (let i = 0; i < 240 && ow.sim.player.alive; i++) step(ow);
    held.clear();
    expect(ow.sim.player.alive).toBe(false);
    step(ow, 120);
    expect(ow.sim.player.alive).toBe(true);
    expect(ow.here).toEqual({ x: 5, y: 2, z: 2 });
  });

  it('a save that stands you somewhere you can\'t stand puts you at the spawn', async () => {
    const { OverworldScene } = await import('../src/scenes/adventure');
    saveAdventure({ ...newAdventure(), pos: { x: 15, y: 1, z: 1 } });
    const { game } = fakeGame();
    expect(new OverworldScene(game).here).toEqual(earth().spawn);
  });
});

describe('the vault round trip', () => {
  it('win a key vault: the door shows cleared, you have a key, you come back to the door; a replay gives no second key', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    const { OverworldScene } = await import('../src/scenes/adventure');
    const door = earth().doors.find((d) => d.vault === 'earth-key-1')!;
    saveAdventure({ ...newAdventure(), pos: door.at, cards: ['opening', 'enter-earth'] });
    const { game, tap } = fakeGame();
    for (const round of [1, 2]) {
      const ow = new OverworldScene(game);
      game.scene = ow;
      tap(ow, 'Space');
      const play = game.scene as unknown as InstanceType<typeof PlayScene> & { win(): void; next(): void; level: { name: string } };
      expect(play).toBeInstanceOf(PlayScene);
      expect(play.level.name).toBe('Vine Bridges');
      play.win();
      expect(loadAdventure()!.cleared).toContain('earth-key-1');
      expect(loadAdventure()!.keys, `keys after win ${round}`).toEqual(['earth-1']);
      play.next();
      await settle();
      const back = game.scene as unknown as InstanceType<typeof OverworldScene>;
      expect(back).toBeInstanceOf(OverworldScene);
      expect(back.here).toEqual(door.at);
    }
  });

  it('leaving a vault without winning also brings you back to its door, uncleared', async () => {
    const { OverworldScene } = await import('../src/scenes/adventure');
    const door = earth().doors.find((d) => d.vault === 'earth-main-1')!;
    saveAdventure({ ...newAdventure(), pos: door.at, cards: ['opening', 'enter-earth'] });
    const { game, tap } = fakeGame();
    const ow = new OverworldScene(game);
    tap(ow, 'Space');
    (game.scene as unknown as { quit(): void }).quit();
    await settle();
    expect(game.scene).toBeInstanceOf(OverworldScene);
    expect((game.scene as unknown as InstanceType<typeof OverworldScene>).here).toEqual(door.at);
    expect(loadAdventure()!.cleared).toEqual([]);
  });

  it('the core gives its relic, and its story card follows', async () => {
    const { OverworldScene, StoryScene } = await import('../src/scenes/adventure');
    const door = earth().doors.find((d) => d.vault === 'earth-core')!;
    saveAdventure({ ...newAdventure(), pos: door.at, cards: ['opening', 'enter-earth'] });
    const { game, tap, step } = fakeGame();
    const ow = new OverworldScene(game);
    tap(ow, 'Space');
    const play = game.scene as unknown as { win(): void; next(): void };
    play.win();
    expect(loadAdventure()!.relics).toEqual(['pickaxe']);
    play.next();
    await settle();
    step(game.scene);
    expect(game.scene).toBeInstanceOf(StoryScene);
    expect(loadAdventure()!.cards).toContain('core-earth');
  });
});

describe('keys, gates and saving', () => {
  it('gates come from the save: key gates once opened, relic gates while the relic is held', () => {
    const ow = earth();
    const key = ow.gates.find((g) => g.kind === 'key')!, crack = ow.gates.find((g) => g.kind === 'pickaxe')!;
    const at = (lv: ReturnType<typeof applyGates>, c: { x: number; y: number; z: number }) => lv.get(c.x, c.y, c.z);
    const shut = applyGates(ow, { opened: [], relics: [] });
    expect(at(shut, key.cells[0].at)).toBe(T.STONE);
    expect(at(shut, crack.cells[0].at)).toBe(T.STONE);
    const open = applyGates(ow, { opened: [key.id], relics: ['pickaxe'] });
    expect(at(open, key.cells[0].at)).toBe(T.EMPTY);
    expect(at(open, crack.cells[0].at)).toBe(T.EMPTY);
    // the map itself is never changed
    expect(at(ow.level, key.cells[0].at)).toBe(T.STONE);
    // every kind of relic gate opens with its relic
    const garden = getRealm('garden')!;
    const g = applyGates(garden, { opened: [], relics: ['heat ward', 'diving helm', 'wind cloak'] });
    for (const gate of garden.gates) for (const c of gate.cells) expect(at(g, c.at), gate.id).toBe(c.open);
    const gShut = applyGates(garden, { opened: [], relics: [] });
    for (const gate of garden.gates) for (const c of gate.cells) expect(at(gShut, c.at), gate.id).toBe(c.closed);
  });

  it('a key opens one key gate and is used up; without a key the gate stays shut', async () => {
    const { OverworldScene } = await import('../src/scenes/adventure');
    const gate = earth().gates.find((g) => g.kind === 'key')!;
    const c = gate.cells[0].at;
    const beside = { x: c.x - 1, y: c.y, z: c.z };
    saveAdventure({ ...newAdventure(), pos: beside, cards: ['opening', 'enter-earth'] });
    const { game, tap } = fakeGame();
    let ow = new OverworldScene(game);
    tap(ow, 'Space');
    expect(ow.sim.lv.get(c.x, c.y, c.z)).toBe(T.STONE);
    const s = loadAdventure()!;
    s.keys = ['earth-1'];
    saveAdventure(s);
    ow = new OverworldScene(game);
    tap(ow, 'Space');
    expect(ow.sim.lv.get(c.x, c.y, c.z)).toBe(T.EMPTY);
    expect(loadAdventure()!.keys).toEqual([]);
    expect(loadAdventure()!.opened).toEqual([gate.id]);
    expect(openGate(loadAdventure()!, gate)).toBe(false);
  });

  it('saves to lre.adventure.v1, and Continue puts you back where you stood with your gates open', async () => {
    const { OverworldScene } = await import('../src/scenes/adventure');
    const s = newAdventure();
    s.pos = { x: 20, y: 6, z: 23 };
    s.keys = ['earth-2'];
    s.relics = ['pickaxe'];
    s.cleared = ['earth-main-1'];
    s.opened = ['earth-gate-1'];
    s.cards = ['opening'];
    saveAdventure(s);
    expect(JSON.parse(localStorage.getItem(ADVENTURE_KEY)!)).toMatchObject({ v: 1, realm: 'earth', keys: ['earth-2'], relics: ['pickaxe'], opened: ['earth-gate-1'] });
    expect(loadAdventure()).toEqual(s);
    const { game } = fakeGame();
    const ow = new OverworldScene(game);
    expect(ow.here).toEqual({ x: 20, y: 6, z: 23 });
    const crack = earth().gates.find((g) => g.kind === 'pickaxe')!.cells[0].at;
    expect(ow.sim.lv.get(crack.x, crack.y, crack.z)).toBe(T.EMPTY);
  });

  it('clearing a vault gives its reward once', () => {
    const s = newAdventure();
    expect(clearVault(s, getVault('earth-key-1')!)).toEqual({ key: 'earth-1' });
    expect(clearVault(s, getVault('earth-key-1')!)).toEqual({});
    expect(clearVault(s, getVault('earth-core')!)).toEqual({ relic: 'pickaxe' });
    expect(s).toMatchObject({ keys: ['earth-1'], relics: ['pickaxe'], cleared: ['earth-key-1', 'earth-core'] });
  });

  it('a side vault gives its treasure once, and the save keeps it', () => {
    const s = newAdventure();
    const v = { ...getVault('earth-main-1')!, id: 'test-side', kind: 'side' as const, reward: { treasure: 'jade idol' } };
    expect(clearVault(s, v)).toEqual({ treasure: 'jade idol' });
    expect(clearVault(s, v)).toEqual({});
    expect(s.treasures).toEqual(['jade idol']);
    saveAdventure(s);
    expect(loadAdventure()!.treasures).toEqual(['jade idol']);
  });

  it('a broken save is ignored rather than crashing', () => {
    localStorage.setItem(ADVENTURE_KEY, '{not json');
    expect(loadAdventure()).toBeNull();
    localStorage.setItem(ADVENTURE_KEY, JSON.stringify({ v: 1, realm: 'nowhere' }));
    expect(loadAdventure()).toBeNull();
  });
});

describe('relic perks', () => {
  it('no relics, no perks: the game plays exactly as before', () => {
    expect(perksFor([])).toEqual({});
    const sim = new Sim(side(['P  ', '@@@']), { perks: perksFor([]) });
    expect(sim.breathMax).toBe(BREATH_MAX);
    expect(sim.player.breath).toBe(BREATH_MAX);
    expect(sim.fireWards).toBe(0);
  });

  it('Pickaxe: digging keeps you busy for less time', () => {
    const busyAfterDig = (perks = {}) => {
      const sim = new Sim(side([' P  ', '####', '@@@@']), { perks });
      sim.update(DT, { dirs: [], digLeft: false, digRight: true });
      return sim.player.busy;
    };
    const base = busyAfterDig();
    expect(base).toBeGreaterThan(0.2);
    expect(busyAfterDig(perksFor(['pickaxe']))).toBeLessThan(base * 0.7);
    // and the other relics don't touch digging
    expect(busyAfterDig(perksFor(['diving helm', 'heat ward', 'wind cloak']))).toBe(base);
  });

  it('Diving helm: more breath under water', () => {
    const pool = ['@P@', '@~@', '@~@', '@@@'];
    const drownTime = (perks = {}) => {
      const sim = new Sim(side(pool), { perks });
      let t = 0;
      for (; t < 20 && sim.player.alive; t += DT) sim.update(DT, { dirs: ['down'], digLeft: false, digRight: false });
      return t;
    };
    const base = drownTime();
    expect(base).toBeGreaterThan(BREATH_MAX * 0.9);
    expect(drownTime(perksFor(['diving helm']))).toBeGreaterThan(base + 2.5);
  });

  it('Heat ward: one touch of fire survived per vault, not two', () => {
    // standing on a flame jet: it fires every few seconds
    const jet = side(['  P  ', '@@J@@']);
    const survive = (perks = {}) => {
      const sim = new Sim(jet, { perks });
      const events: string[] = [];
      let t = 0;
      for (; t < 8 && sim.player.alive; t += DT) {
        sim.update(DT, { dirs: [], digLeft: false, digRight: false });
        events.push(...sim.events.map((e) => e.type));
        sim.events.length = 0;
      }
      return { t, events, wards: sim.fireWards };
    };
    const plain = survive();
    expect(plain.t).toBeLessThan(8);
    expect(plain.events).not.toContain('ward');
    const warded = survive(perksFor(['heat ward']));
    expect(warded.events.filter((e) => e === 'ward')).toHaveLength(1);
    expect(warded.wards).toBe(0);
    // it took the first burst; the next one, after the shield, is the end
    expect(warded.t).toBeGreaterThan(plain.t + WARD_TIME);
    expect(warded.t).toBeLessThan(8);
  });

  it('Heat ward: stepping into lava throws you back out', () => {
    const pool = side(['P L', '@@@']);
    const plain = new Sim(pool);
    run(plain, 1.5, { dirs: ['right'] });
    expect(plain.player.alive).toBe(false);
    const warded = new Sim(pool, { perks: perksFor(['heat ward']) });
    // walk right until the ward takes the touch, then let go
    let warned = false;
    run(warded, 2, () => ({ dirs: warned ? [] : ['right'] }), (sim) => (warned ||= sim.fireWards === 0));
    expect(warded.player.alive).toBe(true);
    expect(warded.player.x).toBe(1);
  });

  it('Wind cloak: a side gust pushes you along more slowly', () => {
    const pushed = (perks = {}) => {
      // a fan blowing right along the floor; stand still in its stream
      const lv = side(['>P      ', '@@@@@@@@']);
      const sim = new Sim(lv, { perks });
      run(sim, 1.2, {});
      return sim.player.x;
    };
    const base = pushed();
    expect(base).toBeGreaterThan(3);
    expect(pushed(perksFor(['wind cloak']))).toBeLessThan(base);
  });

  it('a vault entered with relics plays with their perks; without, with none', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    const { game } = fakeGame();
    saveAdventure(newAdventure());
    const plain = new PlayScene(game, { kind: 'vault', vault: 'earth-main-1', door: { x: 0, y: 0, z: 0 } });
    expect(plain.sim.perks).toEqual({});
    expect(plain.sim.breathMax).toBe(BREATH_MAX);
    saveAdventure({ ...newAdventure(), relics: ['pickaxe', 'diving helm'] });
    const kitted = new PlayScene(game, { kind: 'vault', vault: 'earth-main-1', door: { x: 0, y: 0, z: 0 } });
    expect(kitted.sim.perks).toEqual({ digBusy: 0.6, breathMax: 8 });
    // and an ordinary level never gets perks, whatever the adventure holds
    const ordinary = new PlayScene(game, { kind: 'test', level: side(['P $ E', '@@@@@']), back: game.scene });
    expect(ordinary.sim.perks).toEqual({});
  });
});

describe('progression checks', () => {
  it('the test overworld passes: main path in order, side vaults behind their gates, the way back, no stranding', () => {
    expect(checkProgression(realmIds().map((id) => getRealm(id)!), metas('earth'), { realm: 'earth' })).toEqual([]);
  });

  it('every stand-in vault has a door, and every door a vault', () => {
    const doors = earth().doors.map((d) => d.vault).sort();
    expect(doors).toEqual(vaultsIn('earth').map((v) => v.id).sort());
    for (const v of vaultsIn('earth')) expect(v.build().mode).toBe('iso');
  });

  // small hand-built realms that must be rejected
  const G = 7, U = 4;
  const vm = (id: string, kind: VaultMeta['kind'], extra: Partial<VaultMeta> = {}): VaultMeta => ({ id, realm: 'x', kind, ...extra });

  it('rejects a key spent where it strands you', () => {
    // one key, two key gates: the main vault behind one, nothing but a dead end behind the other
    const b = new OverworldBuilder('x', 'X', 'jungle', 14, 9, 8);
    b.pad(1, 1, 2, 2, G);
    b.start(1, 1, G);
    b.walk(3, 1, 12, 1, G);
    b.walk(4, 2, 4, 3, G);
    b.door('key', 4, 3, G);
    b.walk(7, 2, 7, 5, G);
    b.keyGate('dead-end', 'k', [[7, 3]], G);
    b.keyGate('main-gate', 'k', [[9, 1]], G);
    b.door('main', 12, 1, G);
    const p = checkProgression([b.build()], [vm('key', 'key', { reward: { key: 'k' } }), vm('main', 'main')], { realm: 'x' });
    expect(p.join('\n')).toMatch(/stranded/);
  });

  it('rejects a drop you can\'t climb back from', () => {
    const b = new OverworldBuilder('x', 'X', 'jungle', 12, 9, 6);
    b.walk(1, 1, 5, 1, U);
    b.start(1, 1, U);
    b.door('main', 2, 1, U);
    // off the end of the high walkway and down onto a terrace with no way up
    b.pad(6, 0, 3, 3, G);
    const p = checkProgression([b.build()], [vm('main', 'main')], { realm: 'x' });
    expect(p.join('\n')).toMatch(/no way back/);
  });

  it('rejects a main vault you can never get to', () => {
    const b = new OverworldBuilder('x', 'X', 'jungle', 10, 9, 4);
    b.walk(1, 1, 8, 1, G);
    b.start(1, 1, G);
    b.wall('rock', 'pickaxe', [[5, 1]], G);
    b.door('main', 8, 1, G);
    const p = checkProgression([b.build()], [vm('main', 'main')], { realm: 'x' });
    expect(p.join('\n')).toMatch(/main vault main can't be reached/);
  });

  it('rejects a side vault you can walk into without the relic it is meant to need', () => {
    const b = new OverworldBuilder('x', 'X', 'jungle', 10, 9, 4);
    b.walk(1, 1, 8, 1, G);
    b.start(1, 1, G);
    b.door('main', 3, 1, G);
    b.door('side', 8, 1, G);
    const p = checkProgression([b.build()], [vm('main', 'main'), vm('side', 'side', { requires: [{ relic: 'pickaxe' }] })], { realm: 'x' });
    expect(p.join('\n')).toMatch(/side can be reached without the pickaxe/);
  });

  it('rejects a door to a vault that does not exist', () => {
    const b = new OverworldBuilder('x', 'X', 'jungle', 10, 9, 4);
    b.walk(1, 1, 8, 1, G);
    b.start(1, 1, G);
    b.door('ghost', 3, 1, G);
    expect(checkProgression([b.build()], [], { realm: 'x' }).join('\n')).toMatch(/doesn't exist/);
  });

  it('follows links between realms, both ways', () => {
    const ow: Overworld[] = realmIds().map((id) => getRealm(id)!);
    const g = buildGraph(applyGates(ow[1], { opened: [], relics: [] }), false, false);
    expect(g.n).toBeGreaterThan(0);
    for (const r of ow) for (const l of r.links) expect(ow.find((o) => o.realm === l.to)!.links.some((back) => back.to === r.realm)).toBe(true);
  });
});

describe('Earth, the vertical slice', () => {
  it('is a 40 x 40 jungle realm over several heights, with every Earth vault behind a door, in play order', () => {
    const ow = earth();
    expect([ow.level.w, ow.level.d, ow.theme]).toEqual([40, 40, 'jungle']);
    const heights = new Set(ow.doors.map((d) => d.at.y));
    expect(heights.size).toBeGreaterThanOrEqual(3);
    const order = ['earth-main-1', 'earth-main-2', 'earth-main-3', 'earth-main-4', 'earth-main-5', 'earth-main-6', 'earth-key-1', 'earth-core', 'earth-side-1', 'earth-side-2'];
    expect(vaultsIn('earth').map((v) => v.id)).toEqual(order);
    expect(ow.doors.map((d) => d.vault).sort()).toEqual([...order].sort());
    for (const v of vaultsIn('earth')) expect(v.build().mode, v.id).toBe('iso');
  });

  it('the core and the first side vault sit behind the key gate; the second side vault behind the Pickaxe crack near the start', () => {
    expect(getVault('earth-core')!.requires).toEqual([{ key: 'earth-1' }]);
    expect(getVault('earth-key-1')!.reward).toEqual({ key: 'earth-1' });
    expect(getVault('earth-side-1')!.requires).toEqual([{ key: 'earth-1' }]);
    expect(getVault('earth-side-2')!.requires).toEqual([{ relic: 'pickaxe' }]);
    const ow = earth();
    const crack = ow.gates.find((g) => g.kind === 'pickaxe')!.cells[0].at;
    expect(Math.abs(crack.x - ow.spawn.x) + Math.abs(crack.z - ow.spawn.z)).toBeLessThan(8);
    expect(ow.gates.find((g) => g.kind === 'key')!.key).toBe('earth-1');
    // and the checker proves the rest: in order, gated, no stranding, always a way back
    expect(checkProgression([ow], metas('earth'), { realm: 'earth' })).toEqual([]);
  });

  it('side vaults give treasure, and the realm counts what is done', async () => {
    const { completion } = await import('../src/scenes/adventure');
    const s = newAdventure();
    expect(completion(s, 'earth')).toEqual({ cleared: 0, vaults: 10, found: 0, treasures: 2 });
    clearVault(s, getVault('earth-main-1')!);
    const got = clearVault(s, getVault('earth-side-2')!);
    expect(got).toHaveProperty('treasure');
    expect(completion(s, 'earth')).toEqual({ cleared: 2, vaults: 10, found: 1, treasures: 2 });
  });

  it('the story: three cards, a few short plain lines each, each with its own backdrop', () => {
    const cards = ['opening', 'enter-earth', 'core-earth'].map((id) => getCard(id)!);
    expect(new Set(cards.map((c) => c.backdrop)).size).toBe(3);
    for (const c of cards) {
      expect(c.lines.length).toBeGreaterThanOrEqual(3);
      expect(c.lines.length).toBeLessThanOrEqual(5);
      for (const l of c.lines) expect(l.length, l).toBeLessThanOrEqual(86);
    }
    expect(cards[0].lines.join(' ')).toMatch(/Motherseam/);
    expect(cards[0].lines.join(' ')).toMatch(/Wardens/);
  });
});

describe('no lives in the adventure', () => {
  it('dying in a vault starts it again: no lives lost, never a game over, no lives on the HUD', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    saveAdventure(newAdventure());
    const { game } = fakeGame();
    const play = new PlayScene(game, { kind: 'vault', vault: 'earth-main-1', door: { x: 0, y: 0, z: 0 } }) as unknown as { loseLife(): void; lives: number; state: string; livesCount: boolean; sim: Sim };
    const before = play.lives;
    for (let i = 0; i < 12; i++) {
      play.sim.status = 'dead';
      play.loseLife();
      expect(play.state).toBe('intro');
      expect(play.sim.status).toBe('playing');
    }
    expect(play.lives).toBe(before);
    expect(play.livesCount).toBe(false);
  });

  it('the campaign still has lives', async () => {
    const { PlayScene } = await import('../src/scenes/play');
    const { game } = fakeGame();
    const play = new PlayScene(game, { kind: 'test', level: side(['P $ E', '@@@@@']), back: game.scene }, { lives: 2, score: 0 }) as unknown as { loseLife(): void; lives: number; state: string };
    play.loseLife();
    play.loseLife();
    expect(play.state).toBe('gameover');
  });
});
