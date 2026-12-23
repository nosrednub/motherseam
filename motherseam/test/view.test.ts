// Iso camera rotation: every cell maps to the screen and back, at every angle.
import { describe, it, expect } from 'vitest';
import { Level } from '../src/core/level';
import { Sim } from '../src/core/sim';
import { IsoView, rotateDir, unrotateDir } from '../src/render/isoView';

describe('iso camera rotation', () => {
  const sim = new Sim(new Level(9, 6, 7, 'iso', 'jungle'));

  for (const rot of [0, 1, 2, 3]) {
    it(`picking the top of a cell finds that cell at ${rot * 90} degrees`, () => {
      const v = new IsoView(640, 336);
      v.snapTo(rot);
      v.layout(sim, undefined, true);
      for (let x = 0; x < 9; x++)
        for (let z = 0; z < 7; z++) {
          const [sx, sy] = v.project(x + 0.5, 3, z + 0.5);
          expect(v.pick(sx, sy, 3)).toEqual({ x, y: 3, z });
        }
    });

    it(`at rest the view matches the controls' quarter turn (${rot * 90} degrees)`, () => {
      const v = new IsoView(640, 336);
      v.snapTo(rot);
      v.layout(sim, undefined, true);
      // a step east on the ground moves on screen the way the controls think it does
      const [x0, y0] = v.project(4, 3, 3), [x1, y1] = v.project(5, 3, 3);
      const [vx, vz] = rotateDir(1, 0, rot);
      expect([Math.sign(x1 - x0), Math.sign(y1 - y0)]).toEqual([Math.sign(vx - vz), Math.sign(vx + vz)]);
    });

    it(`screen directions undo cleanly at ${rot * 90} degrees`, () => {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [wx, wz] = unrotateDir(dx, dz, rot);
        expect(rotateDir(wx, wz, rot)).toEqual([dx, dz]);
      }
    });
  }
});

describe('iso Q/E digging', () => {
  it('Q digs the screen-left block on your line, E the screen-right one, at every camera angle', async () => {
    const { isoDigKey } = await import('../src/scenes/play');
    const vec: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
    for (const rot of [0, 1, 2, 3])
      for (const [fdx, fdz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = vec[isoDigKey(fdx, fdz, true, rot)], e = vec[isoDigKey(fdx, fdz, false, rot)];
        // both stay on the line you're facing, one ahead and one behind
        expect(Math.abs(q[0]) === Math.abs(fdx) && Math.abs(q[1]) === Math.abs(fdz)).toBe(true);
        expect([q[0] + e[0], q[1] + e[1]]).toEqual([0, 0]);
        // and Q's block really is further left on screen than E's
        const [qx, qz] = rotateDir(q[0], q[1], rot), [ex, ez] = rotateDir(e[0], e[1], rot);
        expect(qx - qz).toBeLessThan(ex - ez);
      }
  });

  it('a turn swings round smoothly over about half a second, then settles exactly', () => {
    const v = new IsoView(640, 336);
    v.turn(1);
    expect(v.rot).toBe(1); // controls switch at once
    const angles: number[] = [];
    for (let i = 0; i < 40; i++) {
      v.tick(1 / 60);
      angles.push(v.angle);
    }
    expect(angles[5]).toBeGreaterThan(0);
    expect(angles[5]).toBeLessThan(0.5);
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThanOrEqual(angles[i - 1]);
    expect(v.angle).toBe(1);
    expect(v.turning).toBe(false);
    v.turn(-1);
    v.turn(-1); // a second press mid-turn keeps going
    for (let i = 0; i < 80; i++) v.tick(1 / 60);
    expect(v.angle).toBe(-1);
    expect(v.rot).toBe(3);
  });

  it('the runner stays put on screen while the camera turns', () => {
    const big = new Sim(new Level(20, 6, 16, 'iso', 'jungle'));
    const v = new IsoView(640, 336);
    const focus = { x: 3, y: 2, z: 12 };
    v.layout(big, focus, true);
    const at = () => v.project(focus.x + 0.5, focus.y + 0.5, focus.z + 0.5);
    const [sx, sy] = at();
    v.turn(1);
    for (let i = 0; i < 40; i++) {
      v.tick(1 / 60);
      v.layout(big, focus);
      const [x, y] = at();
      expect(Math.abs(x - sx)).toBeLessThanOrEqual(1);
      expect(Math.abs(y - sy)).toBeLessThanOrEqual(1);
    }
  });
});
