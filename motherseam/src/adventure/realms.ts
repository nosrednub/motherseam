// The realms of the iso adventure and their overworlds. Earth is the vertical slice: the Jungle Ruins,
// a realm of terraces, ruins, a river gorge and a mountain with its core sealed at the top
// (docs/iso-adventure.md). The Sky Garden is a little demo of every relic gate, not linked from Earth:
// the tests and developers use it.

import { OverworldBuilder, type Overworld } from './overworld';

/** Earth's walkway tiers (the row of the walkway blocks; you stand one row above): ground, upper terrace, sanctum, summit. */
const G = 10, U = 7, M = 4, S = 1;

/**
 * Earth: the Jungle Ruins. You start in a clearing in the north-west. The old road runs east past the
 * first vault and over the river gorge to the east bank, then south and up a cliff ladder to a ruined
 * plaza. The high bridge takes you back west over the gorge to the foot of the mountain, where the key
 * vault waits beside the barred gate to the sanctum. Through the gate, a ladder climbs to the sanctum and
 * another to the summit and the core. The core's Pickaxe breaks the cracked wall just south of the clearing
 * you started in.
 */
function earth(): Overworld {
  const b = new OverworldBuilder('earth', 'Jungle Ruins', 'jungle', 40, 15, 40);
  const ruin = (x: number, z: number, top: number, h = 2) => b.pillar(x, z, top, h);

  // the river, running north to south down the gorge, two rows below the roads that cross it
  b.water(21, 0, 3, 40, 12);

  // the clearing where you start, between the stumps of an old gateway
  b.pad(2, 2, 4, 4, G);
  b.start(3, 3, G);
  ruin(2, 2, G);
  ruin(5, 2, G);

  // the old road east, and the first vault in the ruins to its north
  b.walk(6, 4, 20, 4, G);
  b.walk(9, 3, 9, 2, G);
  b.pad(8, 0, 3, 2, G);
  ruin(8, 0, G, 3);
  ruin(10, 0, G, 1);
  b.door('earth-main-1', 9, 1, G);
  // the river bridge
  b.walk(21, 4, 23, 4, G);
  // the east bank: the second vault in a shrine to the north
  b.walk(24, 4, 30, 4, G);
  b.walk(27, 3, 27, 2, G);
  b.pad(26, 0, 3, 2, G);
  ruin(26, 0, G);
  ruin(28, 0, G);
  b.door('earth-main-2', 27, 1, G);
  // south along the bank, past the third vault on a terrace to the east
  b.walk(30, 5, 30, 15, G);
  b.walk(31, 9, 32, 9, G);
  b.pad(33, 8, 3, 3, G);
  ruin(35, 8, G);
  ruin(35, 10, G, 1);
  b.door('earth-main-3', 34, 9, G);

  // the cliff, with a ladder up its face to the upper terrace and its ruined plaza
  b.mesa(31, 15, 6, 12, U, G);
  b.ladder(30, 15, U, G);
  b.pad(27, 21, 7, 5, U);
  for (const [x, z] of [[27, 21], [33, 21], [33, 25], [36, 15], [36, 26]]) ruin(x, z, U);
  b.door('earth-main-4', 34, 18, U);

  // the high bridge back west over the gorge, with the fifth vault on a ledge partway
  b.walk(26, 23, 6, 23, U);
  b.walk(17, 24, 17, 25, U);
  b.pad(16, 26, 3, 1, U);
  b.door('earth-main-5', 17, 26, U);

  // the foot of the mountain: the sixth vault, and the key vault in the ruins to the west
  b.walk(6, 24, 6, 27, U);
  b.pad(3, 28, 6, 7, U);
  ruin(3, 34, U);
  ruin(8, 34, U, 1);
  b.door('earth-main-6', 5, 34, U);
  b.walk(2, 31, 1, 31, U);
  b.pad(0, 30, 1, 3, U);
  b.door('earth-key-1', 0, 31, U);

  // the mountain, and the barred gate to the ladder up into its sanctum
  b.mesa(13, 27, 6, 9, M, G);
  b.walk(9, 31, 12, 31, U);
  b.keyGate('earth-gate-1', 'earth-1', [[10, 31]], U);
  b.ladder(12, 31, M, U);
  // the sanctum: the first side vault, and the ladder up to the summit and the core
  b.door('earth-side-1', 17, 34, M);
  b.mesa(14, 27, 3, 3, S, M);
  b.ladder(15, 30, S, M);
  b.door('earth-core', 15, 27, S);
  ruin(14, 27, S, 1);
  ruin(16, 27, S, 1);

  // south of the clearing, a cracked wall the Pickaxe breaks, and a buried shrine beyond it
  b.walk(3, 6, 3, 12, G);
  b.wall('earth-crack', 'pickaxe', [[3, 8]], G);
  b.pad(2, 13, 3, 3, G);
  ruin(2, 15, G);
  ruin(4, 15, G);
  b.door('earth-side-2', 3, 14, G);
  return b.build();
}

/** The Sky Garden: every kind of relic gate, and nothing you need. Not linked from Earth; a demo for tests and developers. */
function garden(): Overworld {
  const G = 7, U = 4;
  const b = new OverworldBuilder('garden', 'Sky Garden', 'frost', 16, 9, 8);
  b.pad(1, 1, 3, 3, U - 1);
  b.start(2, 2, U - 1);
  b.walk(4, 2, 14, 2, U - 1);
  b.story('garden-note', 5, 2, U - 1);
  b.lava('garden-lava', [[6, 2], [7, 2]], U - 1);
  b.wall('garden-deep', 'diving helm', [[10, 2]], U - 1);
  // an updraft from the low terrace up to a sky island
  b.walk(12, 3, 12, 5, G);
  b.ladder(12, 3, U - 1, G);
  b.updraft('garden-draft', 13, 5, 1, G);
  b.pad(13, 6, 2, 2, 1);
  return b.build();
}

const BUILDERS: Record<string, () => Overworld> = { earth, garden };
const cache = new Map<string, Overworld>();

/** The realm the adventure starts in. */
export const FIRST_REALM = 'earth';

export function realmIds(): string[] {
  return Object.keys(BUILDERS);
}

export function getRealm(id: string): Overworld | undefined {
  if (!BUILDERS[id]) return undefined;
  let ow = cache.get(id);
  if (!ow) cache.set(id, (ow = BUILDERS[id]()));
  return ow;
}
