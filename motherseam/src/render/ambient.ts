// Ambient particles that make a level feel alive: wind streaks, lava bubbles, sparks, sparkles.

import { T, DIR_VEC } from '../core/level';
import type { Sim } from '../core/sim';
import type { Fx } from './fx';

export function ambient(sim: Sim, fx: Fx, dt: number) {
  const lv = sim.lv;
  const { w, h } = sim;
  const n = lv.tiles.length;
  const rate = dt * 60;
  for (let i = 0; i < n; i++) {
    const wd = sim.windArr[i];
    const t = lv.tiles[i];
    if (wd < 0 && t !== T.LAVA && t !== T.JET && t !== T.EXIT) continue;
    const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
    if (wd >= 0 && Math.random() < 0.035 * rate) {
      const [dx, dy, dz] = DIR_VEC[wd];
      fx.add({
        x: x + Math.random(), y: y + 0.2 + Math.random() * 0.7, z: z + Math.random(),
        vx: dx * 7, vy: dy * 7, vz: dz * 7, life: 0.35, color: 'rgba(255,255,255,0.7)',
      });
    }
    if (t === T.LAVA && lv.get(x, y - 1, z) !== T.LAVA && Math.random() < 0.012 * rate)
      fx.add({ x: x + Math.random(), y: y + 0.1, z: z + Math.random(), vy: -2.5, grav: 6, life: 0.5, color: '#ffb020' });
    if (t === T.JET && sim.jetState(i) === 1 && Math.random() < 0.3 * rate)
      fx.add({ x: x + 0.3 + Math.random() * 0.4, y: y, z: z + 0.5, vx: (Math.random() - 0.5) * 2, vy: -3, grav: 10, life: 0.3, color: '#ffd060' });
    if (t === T.EXIT && sim.exitOpen && Math.random() < 0.15 * rate)
      fx.add({ x: x + Math.random(), y: y + Math.random() - 0.4, z: z + 0.5, vy: -1, life: 0.6, color: Math.random() < 0.5 ? '#ffffff' : '#a8f0ff' });
  }
}
