// What the design gates share: the 2D gate (designed.test.ts) and the iso vault gate (isoVaults.test.ts)
// hold their levels to the same bar - each need proved by taking it away, wardens kept off the start,
// every ladder climbable - so the checks live here once. Cells are [x, y] in 2D or [x, y, z] in iso.
import { T, type Level } from '../src/core/level';
import { buildGraph } from '../src/core/solver';
import { Sim } from '../src/core/sim';
import { keyFor } from '../src/core/bot';
import type { Need } from '../src/levels/design';
import { runUntil } from './helpers';

/** A warden mustn't be able to reach the runner in the first few seconds (wardens take ~0.25s a cell). */
export const SAFE_STEPS = 12;

export function swap(level: Level, from: number[], to: number): Level {
  const l = level.clone();
  for (let i = 0; i < l.tiles.length; i++) if (from.includes(l.tiles[i])) l.tiles[i] = to;
  return l;
}

/** The level with one kind of help taken away, to prove the level needs it. */
export const without: Record<Exclude<Need, 'dig'>, (l: Level) => Level> = {
  ropes: (l) => swap(l, [T.BAR], T.EMPTY),
  'trap bricks': (l) => swap(l, [T.TRAP], T.STONE),
  fans: (l) => swap(l, [T.FAN], T.STONE),
  triggers: (l) => swap(l, [T.LEVER, T.SWITCH, T.PLATE, T.SECRET], T.STONE),
  'hidden ladder': (l) => swap(l, [T.HIDDEN_LADDER], T.EMPTY),
};

/** The level with its plug pits filled in, as if the wardens were standing in them. */
export function plugged(level: Level, plugs: readonly (readonly number[])[]): Level {
  const l = level.clone();
  for (const [x, y, z = 0] of plugs) l.set(x, y, z, T.STONE);
  l.wardens = l.wardens.filter((m) => !plugs.some(([x, y, z = 0]) => m.x === x && m.y === y && m.z === z));
  return l;
}

const cell = (l: Level, x: number, y: number, z: number) => (l.mode === 'iso' ? `${x},${y},${z}` : `${x},${y}`);

/** Wardens that can walk to the runner's start in fewer than SAFE_STEPS cells. */
export function wardensTooClose(level: Level): string[] {
  const bad: string[] = [];
  const g = buildGraph(level, false);
  const p = level.player;
  const target = level.idx(p.x, p.y, p.z);
  for (const m of level.wardens) {
    // walking distance from the warden to the runner's start
    const dist = new Int32Array(g.n).fill(-1);
    const from = level.idx(m.x, m.y, m.z);
    dist[from] = 0;
    const q = [from];
    for (let qi = 0; qi < q.length && dist[target] < 0; qi++)
      for (let k = g.start[q[qi]]; k < g.start[q[qi] + 1]; k++) {
        const j = g.edges[k];
        if (dist[j] < 0) {
          dist[j] = dist[q[qi]] + 1;
          q.push(j);
        }
      }
    if (dist[target] >= 0 && dist[target] < SAFE_STEPS) bad.push(`warden at ${cell(level, m.x, m.y, m.z)} is ${dist[target]} cells from the start`);
  }
  return bad;
}

/** Ladders that can't be climbed by holding the climb key from the bottom rung to past the top. */
export function ladderProblems(lv: Level): string[] {
  const bad: string[] = [];
  for (let z = 0; z < lv.d; z++)
    for (let x = 0; x < lv.w; x++)
      for (let y = lv.h - 1; y >= 0; y--) {
        // bottom rung of each ladder
        if (lv.get(x, y, z) !== T.LADDER || lv.get(x, y + 1, z) === T.LADDER) continue;
        let top = y;
        while (lv.get(x, top - 1, z) === T.LADDER) top--;
        // an iso dig pod's ladder hangs under a brick lid: you only ever climb down it
        if (lv.mode === 'iso' && lv.get(x, top - 1, z) === T.BRICK) continue;
        const test = lv.clone();
        test.wardens = [];
        test.player = { x, y, z };
        const sim = new Sim(test);
        let fell = false;
        // in iso you climb by pushing toward the wall the ladder leans on
        const wall = sim.ladderWall(x, y, z)!;
        const key = lv.mode === 'side' ? 'up' : keyFor('iso', wall[0], 0, wall[1]);
        runUntil(sim, (s) => (s.player.moving ? s.player.fy : s.player.y) <= top - 1, (y - top + 2) * 0.3, { dirs: [key] }, (s) => {
          if (s.player.moveKind === 'fall' && s.player.moving) fell = true;
        });
        if (fell || !sim.player.alive) bad.push(`ladder at ${cell(lv, x, y, z)} (${fell ? 'fell' : 'died'})`);
        else if (sim.player.y > top - 1) bad.push(`ladder at ${cell(lv, x, y, z)} only reached y=${sim.player.y}`);
      }
  return bad;
}
