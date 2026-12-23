// Warden-helper levels (Designed.assists): gold a warden carries to you, or a plate a warden steps on for you.
// The design gate proves three things about each one (see designed.test.ts):
//   1. it can't be finished without the help - the map as drawn can't be solved, and every named gold
//      piece or plate is out of the runner's reach;
//   2. the wardens really deliver - with the runner standing at the level's wait spot (keeping a hole dug
//      beside it, if the level says so), within DELIVERY_TIME (more on a bigger map)
//      every named plate has fired, every named gold piece has left its ledge, no warden is still carrying,
//      and the map as it then stands can be solved;
//   3. it can be won - the bot plays on from the moment of delivery (a scripted two-stage playthrough:
//      the bot can't plan for a delivery that hasn't happened yet).
import { T, type Level } from '../src/core/level';
import { solve, buildGraph, reach, withReachableTriggersFired } from '../src/core/solver';
import { Sim } from '../src/core/sim';
import { botTimeFor } from '../src/levels/design';

/** A level's assists, in 2D ([x, y]) or iso ([x, y, z]) cells: see Designed.assists and DesignedVault.assists. */
export interface AssistsLike {
  gold?: readonly (readonly number[])[];
  plates?: readonly (readonly number[])[];
  wait?: readonly number[];
  dig?: 'left' | 'right';
}
import { DT, place } from './helpers';

export const DELIVERY_TIME = 60;

/** How long the wardens get to deliver: DELIVERY_TIME on a 28 x 16 map, more in proportion on a bigger one. */
export const deliveryTimeFor = (level: Level) => botTimeFor(level, DELIVERY_TIME);

/** Why the level could be done without the wardens' help (empty if it can't). */
export function assistNotNeeded(level: Level, a: AssistsLike): string[] {
  const bad: string[] = [];
  if (solve(level).ok) bad.push('solvable as drawn, without the wardens\' help');
  const open = withReachableTriggersFired(level) ?? level;
  const r = reach(buildGraph(open, true), open.idx(level.player.x, level.player.y, level.player.z));
  for (const [x, y, z = 0] of a.gold ?? []) {
    if (!level.hasGold(x, y, z)) bad.push(`no gold at ${x},${y}`);
    else if (r[level.idx(x, y, z)]) bad.push(`gold at ${x},${y} is in the runner's reach`);
  }
  for (const [x, y, z = 0] of a.plates ?? []) {
    const t = level.get(x, y, z);
    if (t !== T.PLATE && t !== T.SECRET) bad.push(`no plate at ${x},${y}`);
    else if (y > 0 && r[level.idx(x, y - 1, z)]) bad.push(`plate at ${x},${y} is in the runner's reach`);
  }
  if (a.wait && !r[level.idx(a.wait[0], a.wait[1], a.wait[2] ?? 0)]) bad.push(`wait spot ${a.wait[0]},${a.wait[1]} is out of reach`);
  return bad;
}

/** The sim's map as it stands, as a level to play on from: holes count as the bricks they'll become,
 *  fired plates as stone (they've done their work), and the wardens where they are now. */
export function snapshot(sim: Sim): Level {
  const l = sim.lv.clone();
  for (let i = 0; i < l.tiles.length; i++) {
    if (l.tiles[i] === T.HOLE) l.tiles[i] = T.BRICK;
    if ((l.tiles[i] === T.PLATE || l.tiles[i] === T.SECRET) && sim.isTriggerUsed(i)) l.tiles[i] = T.STONE;
  }
  const p = sim.player;
  l.player = { x: p.x, y: p.y, z: p.z };
  l.wardens = sim.wardens.map((m) => {
    const at = m.alive ? m : m.spawn;
    return { x: at.x, y: at.y, z: at.z, kind: m.wardenKind };
  });
  return l;
}

/** Run the level with the runner waiting at its spot until the wardens have delivered; the level as it
 *  then stands (or null if they never do, or the runner dies waiting). */
export function awaitDelivery(level: Level, a: AssistsLike, opts: { wardenSlow?: number; wardenSmart?: number; seed?: string }): { time: number; level: Level } | null {
  const sim = new Sim(level.clone(), opts);
  if (a.wait) place(sim.player, a.wait[0], a.wait[1], a.wait[2] ?? 0);
  const home = (a.gold ?? []).map(([x, y, z = 0]) => sim.lv.idx(x, y, z));
  const plates = (a.plates ?? []).map(([x, y, z = 0]) => sim.lv.idx(x, y, z));
  const limit = deliveryTimeFor(level);
  for (let t = 0; t < limit; t += DT) {
    sim.update(DT, { dirs: [], digLeft: a.dig === 'left', digRight: a.dig === 'right' });
    sim.events.length = 0;
    if (!sim.player.alive) return null;
    if (!plates.every((i) => sim.isTriggerUsed(i))) continue;
    if (home.some((i) => sim.lv.gold[i])) continue;
    if (sim.wardens.some((m) => m.carrying)) continue;
    // only now the costly check: can the level be finished from here?
    const snap = snapshot(sim);
    if (solve(snap).ok) return { time: sim.time, level: snap };
  }
  return null;
}
