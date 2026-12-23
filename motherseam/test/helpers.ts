import { Level, levelFromRows, type Theme } from '../src/core/level';
import { Sim, type PlayerInput, type SimEvent, type Actor } from '../src/core/sim';
import { isSolid } from '../src/core/rules';

export const DT = 1 / 60;

export function side(rows: string[], theme: Theme = 'jungle', fanLens?: Record<string, number>): Level {
  return levelFromRows(rows, theme, 'test', { fanLens });
}

export type InputFn = Partial<PlayerInput> | ((t: number, sim: Sim) => Partial<PlayerInput>);

/** Run the sim; returns every event. `each` is called after every tick. */
export function run(sim: Sim, seconds: number, input: InputFn = {}, each?: (sim: Sim, t: number) => void): SimEvent[] {
  const events: SimEvent[] = [];
  for (let t = 0; t < seconds; t += DT) {
    const i = typeof input === 'function' ? input(t, sim) : input;
    sim.update(DT, { dirs: [], digLeft: false, digRight: false, ...i });
    events.push(...sim.events);
    sim.events.length = 0;
    each?.(sim, t);
  }
  return events;
}

/** Teleport an actor to a cell, standing still. */
export function place(a: Actor, x: number, y: number, z = 0) {
  a.x = a.fx = x;
  a.y = a.fy = y;
  a.z = a.fz = z;
  a.moving = false;
  a.t = 0;
}

export const at = (a: Actor) => [a.x, a.y, a.z];

/** Run until `done` is true (or time runs out). Returns whether it finished. */
export function runUntil(sim: Sim, done: (sim: Sim) => boolean, max: number, input: InputFn = {}, each?: (sim: Sim, t: number) => void): boolean {
  for (let t = 0; t < max; t += DT) {
    if (done(sim)) return true;
    run(sim, DT, typeof input === 'function' ? (tt, s) => input(t + tt, s) : input, each);
  }
  return done(sim);
}

/** Walk sideways until standing still in column x. */
export function walkTo(sim: Sim, x: number, max = 3): boolean {
  return runUntil(sim, (s) => s.player.x === x && !s.player.moving, max, (_, s) => ({ dirs: s.player.x < x ? ['right'] : s.player.x > x ? ['left'] : [] }));
}

/** How alike two levels' solid shapes are (0 = nothing shared, 1 = the same). Maps of different sizes count as different. */
export function likeness(a: Level, b: Level): number {
  if (a.w !== b.w || a.h !== b.h) return 0;
  let both = 0, either = 0;
  for (let i = 0; i < a.tiles.length; i++) {
    const sa = isSolid(a.tiles[i]), sb = isSolid(b.tiles[i]);
    if (sa && sb) both++;
    if (sa || sb) either++;
  }
  return either ? both / either : 1;
}
