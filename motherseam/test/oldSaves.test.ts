import { expect, it } from 'vitest';
import { Level, type LevelJSON } from '../src/core/level';

it('levels saved before the wardens got their name still load them', () => {
  const level = new Level(8, 4, 1);
  level.wardens = [{ x: 2, y: 1, z: 0, kind: 'chaser' }, { x: 5, y: 1, z: 0, kind: 'patrol' }];
  const { wardens, ...rest } = level.toJSON();
  const old = { ...rest, monks: wardens } as unknown as LevelJSON;
  expect(Level.fromJSON(old).wardens).toEqual(level.wardens);
});
