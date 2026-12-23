// The warden-helper checks (test/assists.ts) have teeth: they pass a warden that really delivers, and fail
// one that never does, or "help" the runner never needed.
import { describe, it, expect } from 'vitest';
import { levelFromRows } from '../src/core/level';
import { autoplay } from '../src/core/bot';
import type { Assists } from '../src/levels/design';
import { assistNotNeeded, awaitDelivery } from './assists';

const opts = { wardenSlow: 1.5, wardenSmart: 0.8, seed: 'a' };
const level = (rows: string[]) => levelFromRows(rows, 'frost', 'assist test');

// a hunter on a ledge the runner can't reach picks up the gold there and comes down for you;
// the runner keeps a hole dug beside it, and the hunter drops the gold above the hole when it falls in
const CARRIER = [
  '                    ',
  ' M $                ',
  '@@@@                ',
  '                    ',
  '                    ',
  '            P   E   ',
  '@@@@@@@@####@@@@@@@@',
];
// a hunter crosses a plate on its ledge on its way down, and the plate opens the gate to the gold
const PLATE = [
  '                    ',
  ' M                  ',
  '@@@@@T@@            ',
  '                    ',
  '                    ',
  '            P   G$E ',
  '@@@@@@@@####@@@@@@@@',
];
// a blue warden walled in on its ledge: it picks the gold up and puts it down again, but never brings it
const WALLED_IN = [
  '                    ',
  '@ B $@              ',
  '@@@@@@              ',
  '                    ',
  '                    ',
  '            P   E   ',
  '@@@@@@@@####@@@@@@@@',
];

describe('warden-helper checks', () => {
  it('a warden that carries the gold down to you passes', () => {
    const a: Assists = { gold: [[3, 1]], dig: 'left' };
    expect(assistNotNeeded(level(CARRIER), a)).toEqual([]);
    const done = awaitDelivery(level(CARRIER), a, opts);
    expect(done).not.toBeNull();
    expect(autoplay(done!.level, { wardens: true, ...opts, maxTime: 120 }).ok).toBe(true);
  });

  it('a warden that steps on a plate you can\'t reach passes', () => {
    const a: Assists = { plates: [[5, 2]], dig: 'left' };
    expect(assistNotNeeded(level(PLATE), a)).toEqual([]);
    const done = awaitDelivery(level(PLATE), a, opts);
    expect(done).not.toBeNull();
    expect(autoplay(done!.level, { wardens: true, ...opts, maxTime: 120 }).ok).toBe(true);
  });

  it('a warden that never delivers fails', () => {
    const a: Assists = { gold: [[4, 1]], dig: 'left' };
    expect(assistNotNeeded(level(WALLED_IN), a)).toEqual([]);
    expect(awaitDelivery(level(WALLED_IN), a, opts)).toBeNull();
  });

  it('help the runner never needed fails', () => {
    // the same gold, but now on the runner's own floor
    const rows = CARRIER.map((r, y) => (y === 1 ? ' M                  ' : y === 5 ? '        $   P   E   ' : r));
    expect(assistNotNeeded(level(rows), { gold: [[8, 5]] }).length).toBeGreaterThan(0);
    // and a plate the runner can walk onto itself
    expect(assistNotNeeded(level(PLATE.map((r, y) => (y === 6 ? '@@@@@@@@####T@@@@@@@' : r))), { plates: [[12, 6]] }).length).toBeGreaterThan(0);
  });
});
