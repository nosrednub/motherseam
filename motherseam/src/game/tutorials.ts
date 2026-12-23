// Hand-built levels: the Training Grounds, and an intro level for each element.

import { Level, T, BOMB, POWER, levelFromRows, type Theme } from '../core/level';
import { IsoBuilder } from '../core/isoBuild';

const STONE_ROW = '@@@@@@@@@@@@@@@@@@@@';

const TRAINING_SIDE: (() => Level)[] = [
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        ' P    $    $    $ E ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Run and Grab',
      { hint: 'Use the ARROW KEYS to run. Grab all the gold, then step into the glowing EXIT.' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  $      E      $   ',
        '#####H#######H######',
        '     H       H      ',
        '     H       H      ',
        '  P  H       H   $  ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Ladders',
      { hint: 'Climb LADDERS with UP and DOWN. Hold UP at the top to step off.' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  P   ---$----    E ',
        '######        ###H##',
        '                 H  ',
        '                 H  ',
        '   $    $     $  H  ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Ropes',
      { hint: 'Grab a ROPE to cross gaps hand over hand. Press DOWN to let go and drop.' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  P              E  ',
        '################H###',
        '                H   ',
        '                H   ',
        '   $   $    $   H   ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Dig!',
      { hint: 'Press Z to blast the brick down-LEFT of you, X for down-RIGHT. Then drop through the hole!' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        ' $  M           P E ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Trap a Warden',
      { hint: 'Wardens are deadly to touch. Dig a hole in front of one to trap it - then run right over its head!' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  P             E   ',
        '##################H#',
        '                  H ',
        '      $           H ',
        '##################H#',
        '                  H ',
        '   $    $   $     H ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Dig Deeper',
      { hint: 'Dig, drop, and dig again. Holes refill after a few seconds - never get caught inside one!' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  P              E  ',
        '@@@@@@@@##@@@@@@@@H@',
        '                  H ',
        '    $      $      H ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Solid Stone',
      { hint: 'Carved STONE blocks cannot be dug - only bricks. Find the bricks to get below.' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '  $          M      ',
        '#H##################',
        ' H    M          $  ',
        ' H##################',
        ' H                  ',
        ' H   $   P     $  E ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Warden Run',
      { hint: 'You can stand on a warden\'s head, but never let one touch you from the side or land on you.' },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        ' P  .               ',
        '@@@@@@@@@##@@@@@@@@@',
        '@@@@@@@@@##@@@@@@@@@',
        '                    ',
        '   $    $     $   E ',
        STONE_ROW,
      ],
      'jungle',
      'Bombs Away',
      {
        hint: `BOMBS: run over one to grab it. {bomb} drops it in front of you. A Y bomb blasts straight up and down through bricks - step aside!`,
        items: { '4,2': BOMB.Y },
      },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        'KP      $       GGE ',
        '@@@gggg@@@@@@@T@@@@@',
        '@@@LLLL@@@@@@@@@@@@@',
        STONE_ROW,
      ],
      'jungle',
      'Levers and Plates',
      {
        hint: `Face a LEVER and press {use}: its bridge appears for a few seconds - hurry! Floor PLATES fire once and stay. Matching colors are linked.`,
        channels: { '14,3': 1, '16,2': 1, '17,2': 1 },
      },
    ),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        ' P   $    O      M E',
        STONE_ROW,
      ],
      'jungle',
      'Alcove',
      { hint: 'Duck into a dark ALCOVE and wardens cannot see you - they walk right past. Slip out behind them.' },
    ),
  // ---- power-ups: each one is the only way past its warden ----
  () =>
    powerLevel(' P .   $     M   $ E', 'Ghostlight', { '3,3': POWER.GHOSTLIGHT },
      'POWER-UPS glow on the floor - run over one to carry it. Press {use} to fire it. The GHOSTLIGHT makes you invisible for a few seconds: wardens lose sight of you and you walk right through them. Stone floor - no digging past this one!'),
  () =>
    powerLevel('        .P     M  $E', 'Brickskin', { '8,3': POWER.BRICKSKIN },
      'BRICKSKIN turns you into a brick, and wardens walk right past a brick. Grab it, wait for the warden to come close, press {use}, let it go by - then press any arrow to change back and run.'),
  () =>
    powerLevel(' P.$     M   M  M  E', 'Warden Mask', { '2,3': POWER.MASK },
      'The WARDEN MASK disguises you as a warden. Press {use} and the whole crowd takes you for one of their own - walk right through them to the exit before it wears off.'),
  () =>
    powerLevel(' P..      M   M  $ E', 'Boulder', { '2,3': POWER.LIFE, '3,3': POWER.BOULDER },
      'The EXTRA LIFE works the moment you touch it. Then grab the BOULDER and press {use}: curl up in stone, roll right over wardens and squash them flat. Blasts can\'t hurt you either.'),
  () =>
    powerLevel(' P .            M$E', 'Tread Mines', { '3,3': POWER.TREAD_MINE },
      'TREAD MINES come in threes. Press {use} to lay one where you stand - it arms when you step off. Lay one, back away and let the warden run onto it. Never step on your own mine!'),
  () =>
    powerLevel(' P .            M$E', 'Fool\'s Gold', { '3,3': POWER.FOOLS_GOLD },
      'FOOL\'S GOLD is a trap. Face the warden and press {use} to set it in front of you. The warden grabs for it and freezes solid - frozen wardens can\'t hurt you, so walk on past!'),
  () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '@@@@@@@@@@@@@@@@@@@@',
        ' P .x     ##     $ E',
        STONE_ROW,
      ],
      'jungle',
      'Plunger',
      {
        hint: 'With a PLUNGER in hand, {bomb} sets the bomb right where you stand and it waits. Set one beside the wall, walk well away, then press {use} to set it off. Bombs you set this way go off together.',
        items: { '3,3': POWER.PLUNGER, '4,3': BOMB.X },
      },
    ),
];

/** A one-lane power-up lesson on a stone floor: there's no digging past the wardens. */
function powerLevel(row: string, name: string, items: Record<string, number>, hint: string): Level {
  return levelFromRows(['                    ', '                    ', '                    ', row, STONE_ROW], 'jungle', name, { hint, items });
}

/** Training levels that need a bomb or a power-up the solver and test bot don't model (each has a scripted test). */
export const SCRIPTED_PUZZLES = new Set(['Bombs Away', 'Ghostlight', 'Brickskin', 'Warden Mask', 'Boulder', 'Tread Mines', 'Fool\'s Gold', 'Plunger']);

/** Training, split into the 2D track and the Iso track. */
export const TRAINING: Record<'side' | 'iso', (() => Level)[]> = { side: TRAINING_SIDE, iso: [isoCorners, isoLadders, isoBlueWarden, isoWildWarden, isoLeverBridge] };

function isoLevel(name: string, hint: string, w = 10, d = 10): [Level, IsoBuilder] {
  const lv = new Level(w, 8, d, 'iso', 'jungle');
  lv.name = name;
  lv.hint = hint;
  return [lv, new IsoBuilder(lv)];
}

/** Iso 1: the four diagonal directions, edges that hold you, and corners you can drop from. */
function isoCorners(): Level {
  const [lv, b] = isoLevel(
    'Four Ways and Corners',
    'ISO: the arrows run the four diagonals. Edges hold you in, but you can drop off a CORNER - the yellow ring shows where you will land.',
  );
  b.walk(1, 1, 6, 1, 3); // high walkway
  b.walk(7, 1, 7, 7, 6); // low walkway, starting just past the high one's end
  b.walk(2, 7, 6, 7, 6);
  lv.player = { x: 1, y: 2, z: 1 };
  for (const [x, y, z] of [[3, 2, 1], [5, 2, 1], [7, 5, 4], [4, 5, 7]]) lv.setGold(x, y, z, true);
  lv.set(2, 5, 7, T.EXIT);
  return lv;
}

/** Iso 2: run into a ladder to climb it, run toward its top to climb down. */
function isoLadders(): Level {
  const [lv, b] = isoLevel('Ladders', 'Run into the bottom of a LADDER to climb it. Run toward its top to climb down. Press sideways to hop off.');
  b.walk(1, 5, 6, 5, 6); // low walkway
  b.walk(6, 4, 6, 4, 6); // foot of the ladder
  b.ladder(6, 4, 3, 6);
  b.walk(6, 3, 6, 1, 3); // high walkway, leading away from the ladder
  b.walk(5, 1, 1, 1, 3);
  lv.player = { x: 1, y: 5, z: 5 };
  for (const [x, y, z] of [[3, 5, 5], [6, 2, 2], [3, 2, 1]]) lv.setGold(x, y, z, true);
  lv.set(1, 2, 1, T.EXIT);
  return lv;
}

/** Iso 3: a blind blue warden walking its track toward you. */
function isoBlueWarden(): Level {
  const [lv, b] = isoLevel(
    'Blind Warden',
    'Blue wardens are blind and walk their track. The cyan markers show which block {digLeft} and {digRight} dig - dig in its path as it comes and it drops in.',
    12,
    6,
  );
  b.walk(0, 3, 11, 3, 5);
  lv.player = { x: 9, y: 4, z: 3 };
  lv.wardens = [{ x: 4, y: 4, z: 3, kind: 'patrol' }];
  lv.setGold(1, 4, 3, true);
  lv.set(11, 4, 3, T.EXIT);
  return lv;
}

/** Iso 4: a wild purple warden that chases once it spots you. */
function isoWildWarden(): Level {
  const [lv, b] = isoLevel(
    'Wild Warden',
    'Purple wardens chase you once you get close. Trap one, then STAND on its force field until the brick refills to finish it off.',
  );
  b.walk(1, 1, 8, 1, 6);
  b.walk(8, 2, 8, 8, 6);
  b.walk(7, 8, 1, 8, 6);
  b.walk(1, 7, 1, 2, 6);
  lv.player = { x: 1, y: 5, z: 1 };
  lv.wardens = [{ x: 8, y: 5, z: 8, kind: 'wanderer' }];
  for (const [x, z] of [[8, 1], [1, 8], [8, 5]]) lv.setGold(x, 5, z, true);
  lv.set(4, 5, 1, T.EXIT);
  return lv;
}

/** Iso 5: a lever that brings a bridge in for a few seconds. */
function isoLeverBridge(): Level {
  const [lv, b] = isoLevel('Lever Bridge', 'Face the LEVER and press {use}. The ghost bridge turns solid for a few seconds - run across before it fades!', 12, 8);
  b.walk(1, 3, 4, 3, 5);
  b.walk(9, 3, 11, 3, 5);
  for (let x = 5; x <= 8; x++) lv.set(x, 5, 3, T.PHASE_OFF);
  // the lever sits on its own footing beside the start of the walkway
  lv.set(4, 4, 2, T.LEVER);
  lv.set(4, 5, 2, T.STONE);
  lv.set(4, 6, 2, T.STONE);
  lv.player = { x: 2, y: 4, z: 3 };
  lv.setGold(10, 4, 3, true);
  lv.set(11, 4, 3, T.EXIT);
  return lv;
}

const STONE28 = '@@@@@@@@@@@@@@@@@@@@@@@@@@@@';

/** A hand-built side level; '&' is gold hanging on a chain. */
function showcase(rows: string[], theme: Theme, name: string, fanLens?: Record<string, number>): Level {
  const hanging: [number, number][] = [];
  const grid = rows.map((r, y) => [...r].map((c, x) => (c === '&' ? (hanging.push([x, y]), '=') : c)).join(''));
  const lv = levelFromRows(grid, theme, name, { fanLens });
  for (const [x, y] of hanging) lv.setGold(x, y, 0, true);
  return lv;
}

/**
 * Hand-built levels in the spirit of the 80s originals, played right after a world's
 * intro level. Each is built around one idea, with no hint: working it out is the point.
 */
export const SHOWCASE: Partial<Record<Theme, (() => Level)[]>> = {
  jungle: [
    // the ladder is walled off from the middle floors: dig down floor by floor, clearing each before you drop
    () =>
      levelFromRows(
        [
          '                            ',
          '                            ',
          '                            ',
          '  P       $        $   E    ',
          '##########################H#',
          '                         @H ',
          '    $        $     B     @H ',
          '##########################H#',
          '                         @H ',
          '        $        $       @H ',
          '##########################H#',
          '                          H ',
          '   $        $          $  H ',
          STONE28,
          STONE28,
          STONE28,
        ],
        'jungle',
        'Down Through the Floors',
      ),
    // gold on stone posts under a long rope: let go at exactly the right spot
    () =>
      levelFromRows(
        [
          '                            ',
          '                            ',
          '                            ',
          '  E       P                 ',
          '######@@@@@@@@@@@@@@@@@@@@H@',
          '                          H ',
          'H-------------------------H ',
          'H                         H ',
          'H   $     $      $    $   H ',
          'H   @     @      @    @   H ',
          'H                         H ',
          'H      $    B     $       H ',
          STONE28,
          STONE28,
          STONE28,
          STONE28,
        ],
        'jungle',
        'Rope Drops',
      ),
    // three sealed brick vaults: dig in from the ladder, then dig out through the floor
    () =>
      levelFromRows(
        [
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          'P    $       $        E   V ',
          '###H######H######H#######H##',
          '   H      H      H       H  ',
          ' #####  #####  #####     H  ',
          ' #$ $#  #$$ #  # $$#     H  ',
          ' #####  #####  #####     H  ',
          '                         H  ',
          STONE28,
          STONE28,
        ],
        'jungle',
        'The Vaults',
      ),
  ],
  temple: [
    // pearl dive under the stone shelves: plan each breath
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '  E            B            ',
          '@@@@H@@@@@@@@@@@@@@@@@@@@@@@',
          '    H                       ',
          '    H  P      $             ',
          '@@~~~~@@@@@~~~~~~@@@@@~~~~@@',
          '@~~~~~~~~~~~~~~~~~~~~~~~~~~@',
          '@~~%~~~~~~~~~%~~~~~~~~~~%~~@',
          '@~~~~~~~@@@~~~~~~~@@@~~~~~~@',
          '@~~~~~%~~@~~~~~~%~~@~~~~%~~@',
          STONE28,
          STONE28,
          STONE28,
        ],
        'temple',
        'Pearl Diving',
      ),
    // dig into each vault from its ladder, dig out through its floor and drop into the flood
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          'P    $       $        E   B ',
          '###H######H######H#######H##',
          '   H      H      H       H  ',
          ' #####  #####  #####     H  ',
          ' #$ $#  #$$ #  # $$#     H  ',
          ' #####  #####  #####     H  ',
          '                         H  ',
          '~~~~~~%~~~~~~~~~~~%~~~~~~H~~',
          STONE28,
        ],
        'temple',
        'Flooded Vaults',
      ),
    // dig through the floor into the flooded cistern, dive for the gold and swim out by the drain
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '  P      $         $   E    ',
          '#########################H##',
          '~~~~~~~~~~~~~~~~~~~~~~~~@H  ',
          '~~~%~~~~~~~~~~~%~~~~~~~~@H  ',
          '~~~~~~~~~%~~~~~~~~~~%~~~@H  ',
          '@@@@@@@@@@@@ @@@@@@@@@@@@H@@',
          '                         H  ',
          '   $          $     B    H  ',
          '############################',
          STONE28,
          STONE28,
          STONE28,
          STONE28,
        ],
        'temple',
        'The Cistern',
      ),
  ],
  foundry: [
    // gold on the chains and on islands in the lava: drop from the chain onto an island, climb its ladder back up
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '  E    P            B       ',
          'H@@@@@@@@@@@@@@@@@@@@@@@@H@@',
          'H                        H  ',
          'H=====&=====&========&===H  ',
          'H   H      H       H     H  ',
          'H   H$     H$      H$    H  ',
          'H   @@     @@      @@    H  ',
          'HLLLLLLLLLLLLLLLLLLLLLLLLH  ',
          STONE28,
          STONE28,
          STONE28,
          STONE28,
        ],
        'foundry',
        'Chain Gang',
      ),
    // dig down floor by floor - but only where there is no lava waiting underneath
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '  P     $        $     E    ',
          '##########################H#',
          '                         @H ',
          '                         @H ',
          '     $    $      $       @H ',
          '@@LL@@@@@###LL@@@@@@@@####H#',
          '                         @H ',
          '     $    $          $   @H ',
          '##LLL#######LLLL##########H#',
          '                          H ',
          '   $       $   B    $     H ',
          '############################',
          STONE28,
        ],
        'foundry',
        'Forge Floors',
      ),
    // time your way past the flame jets, dig through the vaults and drop onto the chains above the lava
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          '                            ',
          'P    $       $        E     ',
          '###H####J#H###J##H#######H##',
          '   H      H      H       H  ',
          ' #####  #####  #####     H  ',
          ' #$ $#  #$$ #  # $$#     H  ',
          ' #####  #####  #####     H  ',
          '                         H  ',
          '=========================H==',
          'LLLLLLLLLLLLLLLLLLLLLLLLLLLL',
        ],
        'foundry',
        'Furnace Vaults',
      ),
  ],
  frost: [
    // ride the updrafts and step off onto the ledges at the right height
    () =>
      showcase(
        [
          '                            ',
          ' E                          ',
          '@@@@ @@@@@@@@ @@@@@@@@ @@@@@',
          '                            ',
          '                            ',
          '     $        $        $    ',
          '     @        @        @    ',
          '                            ',
          '                            ',
          '   $        $        $      ',
          '   @        @        @      ',
          '                            ',
          '                            ',
          ' P       B                  ',
          '@@@@^@@@@@@@@^@@@@@@@@^@@@@@',
          STONE28,
        ],
        'frost',
        'Updraft Ledges',
        { '4,14': 13, '13,14': 13, '22,14': 13 },
      ),
    // ride the updraft to the top, then dig your way back down
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '  E     $         $        @',
          '########################## @',
          '                         @ @',
          '                         @ @',
          '    $       $  B   $     @ @',
          '########################## @',
          '                         @ @',
          '                         @ @',
          '   $      $        $     @ @',
          '########################## @',
          '  P   $         $          @',
          '@@@@@@@@@@@@@@@@@@@@@@@@@@^@',
          STONE28,
        ],
        'frost',
        'The Spire',
        { '26,14': 11 },
      ),
    // drop from the rope onto the posts, then ride the updraft back up
    () =>
      showcase(
        [
          '                            ',
          '                            ',
          '                            ',
          '  E       P                 ',
          'H#####@@@@@@@@@@@@@@@@@@@@ @',
          'H                           ',
          'H-------------------------  ',
          '                            ',
          '    $     $      $    $     ',
          '    @     @      @    @     ',
          '                            ',
          '       $    B     $         ',
          '##########################^@',
          STONE28,
          STONE28,
          STONE28,
        ],
        'frost',
        'Updraft Rope',
        { '26,12': 9 },
      ),
  ],
};

/** The first level of each element world teaches that element. */
export const ELEMENT_INTROS: Record<Theme, () => Level> = {
  jungle: () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '  P             $ E ',
        '#####CCCCCC###X##H##',
        '                 H  ',
        '                 H  ',
        '      $  $       H  ',
        '####################',
        STONE_ROW,
      ],
      'jungle',
      'Crumbling Floors',
      { hint: 'EARTH: cracked floors crumble a moment after you step on them. Some bricks are fake!' },
    ),
  temple: () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '  P               E ',
        '#####~~~~~~~~#######',
        '@@@@@~~%~~%~~@@@@@@@',
        STONE_ROW,
      ],
      'temple',
      'Deep Water',
      { hint: 'WATER: swim across the surface. Press DOWN to dive for gold - and watch your AIR meter!' },
    ),
  foundry: () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '                    ',
        '                    ',
        '  P   ======    $ E ',
        '######LLLLLL##J#####',
        STONE_ROW,
      ],
      'foundry',
      'Lava and Jets',
      { hint: 'FIRE: lava is deadly - cross it on the chains. Flame jets fire on a timer, so wait for a gap.' },
    ),
  frost: () =>
    levelFromRows(
      [
        '                    ',
        '                    ',
        '          $   E     ',
        '######## ###########',
        '                    ',
        '                    ',
        '  P             $  <',
        '########^###########',
        STONE_ROW,
      ],
      'frost',
      'Updraft',
      { hint: 'AIR: stand in an UP-FAN\'s breeze to ride it up, then step off. Side fans push you around.', fanLens: { '8,7': 5, '19,6': 6 } },
    ),
};
