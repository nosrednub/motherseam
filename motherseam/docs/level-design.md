# Level design plan

This plan replaces the generated campaign with levels that are each designed on purpose. It covers the 2D campaign and turns Iso into a separate game with its own overworld and story. Claude owns the design, review, difficulty and testing, and works through this document across sessions. Each finished chapter or milestone gets its own commit.

## Why

An audit of the 344 generated levels (2026-11-16) found:

- Every 2D level used the same skeleton: three stacked bands of four 6×5 rooms, with ladders only in the same four shafts.
- 83% of levels put the exit on the top row.
- 91% of levels started a warden near the top, and 54% had a warden within 7 cells of the door.
- There were only 19 room types, and plain filler rooms took up a third of every level.
- Every water pool was open at the sides. This is fixed in d32f0f6.

Shuffling start and exit positions was tried and rejected. A start or exit has to be where it is because the level needs it.

What good levels in the genre do, from studying the digging games of the 80s:

- **One idea per level.** A ladder forest, a rope field, a trap-brick field, undiggable shelves that force your dig columns, a pyramid, a mirrored layout, a picture.
- **Wardens are puzzle pieces.** They act as bridges, stairs, lifts and gold carriers, and as plugs that fill a pit.
- **Hidden escape ladders.** These are usually short stubs that appear when the last gold is taken, and not always at the top.
- **Empty space on purpose.** It forms shapes or hints at the solution.

## The design criteria

Every campaign level is judged on these criteria. The automated checks enforce the ones a machine can measure, and Claude judges the rest by reading and looking at each level.

1. **One clear idea.** The level is built around a single trick or set piece, and that trick is required. The solver checks that the level can't be solved without it.
2. **Every placement has a reason.**
   - The brief says why the runner starts where they do: what it shows them first, and what it commits them to.
   - It says why the exit is where it is: the tension at the end, or the payoff for the route.
   - It says why each warden is where it is: guard, carrier, bridge, hunter or plug.
3. **Readable.** You can see the problem from the first screen. Hidden things, such as trap bricks, hidden ladders and secret plates, are used deliberately and taught first.
4. **Fair.** It is always beatable. No warden can reach you in the first 3 seconds. Pools are walled and every ladder can be climbed.
5. **Teaches, then tests.** Each new idea is introduced alone and safely, then developed, then combined with earlier ideas, then given a twist.
6. **Difficulty in its place.** Measured difficulty rises across a world in a sawtooth: each chapter opens a little easier than the last one ended, and climbs past it.
7. **Variety.**
   - Neighbouring levels never share an archetype or the same overall shape.
   - Across a chapter, starts, exits and silhouettes vary.
   - Across a world, every tile type and every classic challenge type appears.
8. **Looks designed.** Some levels are shapes or pictures. Symmetry and empty space are used on purpose, and the world's element shapes the architecture: basins, aqueducts, lava rivers, wind towers.

## 2D campaign

### Primers, unlocking and the difficulty curve

- **Primers.** Every world opens with about five wordless primers: one element each, nothing to lose (every fall has a way back), no hint text. Players learn by playing. The Training Grounds world still teaches the basics (running, ladders, ropes, digging, trapping, devices, power-ups).
- **Unlocking.** The next world opens once you've cleared the previous world's primers and first two chapters (25 levels), where its skills are taught. The rest of a world is there to come back to. Developer mode opens everything.
- **The curve.** `src/levels/curve.ts` sets a band for each chapter: the bot's win rate with wardens, averaged over six tries a level. It falls from about 95-100% for the primers to 35-68% for chapter 10, eases off for the chapter 5 breather, and sits 4% lower per later world. `test/curve.test.ts` fails if a chapter leaves its band. Within a chapter the later levels should be the harder ones.
- **Turning the dial.** More wardens at once is the honest lever, because it's harder for people and the bot alike. Making a warden a dark hunter is not: the bot traps hunters easily, though people find them harder. Every level still has to be beaten by the bot at least once in four tries.


There are four worlds of 100 levels each, after Training, plus each world's primers. Each world is ten chapters of ten levels, and each chapter has one theme:

| Chapter | Role |
|---|---|
| 1 | The world's element, introduced alone and safely |
| 2–3 | The element combined with classic skills: digging, ropes, trap bricks |
| 4 | Wardens as puzzle pieces, using the element |
| 5 | Breather and set pieces: picture and symmetric levels |
| 6–8 | Harder combinations; a new twist from the element |
| 9 | Gauntlet: long levels that mix everything so far |
| 10 | Mastery, ending in the world's finale level |

Within a chapter, levels follow this pattern: introduce, practise, combine, twist, breather, harder, harder, trick, test, finale.

Chapters designed from 2026-11-17 on (Fire 4+, Water and Air 7+) use steeper bands (`STEEP_BANDS` in `src/levels/curve.ts`): a level only has to be beatable, so the hardest chapters average 10-35% and a level passes the design gate if the bot wins any of 10 runs. Hard levels can lean on perfect timing or on how wardens move (one bringing gold to you). Existing chapters keep the bands they were built to.

### Archetypes

These are the shapes and challenges levels are built around. Every world uses most of them, in its own element's form.

- **Classic layouts:**
  - Ladder forest.
  - Rope field.
  - Trap-brick field (false floors, a pachinko drop).
  - Undiggable shelves that force your dig columns.
  - Brick mass: tunnel through a big block to reach the gold inside.
  - Pyramid, and upside-down pyramid.
  - Mirrored levels.
  - Picture levels.
  - Diagonal channels.
  - Gold columns (a race).
  - A red-herring route.
- **Digging:**
  - Timed dig-throughs.
  - Staircases: two or more layers down.
  - Dig-and-drop under the stone.
  - Sealed pockets.
- **Wardens:**
  - Trap a warden and cross on its head.
  - Lure wardens one at a time to a single dig spot.
  - A warden carries gold to you.
  - Kill wardens to plug a pit.
  - Ride a falling warden.
- **Flow:**
  - Descent: start high, every drop is one-way.
  - Climb.
  - Round trip: the exit is back near the start.
  - Hidden escape ladder.
  - Exit in plain sight but out of reach.
- **Elements:**
  - **Earth:** crumbling bridges over pits, trap-brick false floors, vine ropes.
  - **Water:** walled basins, flooded chambers, aqueduct channels, breath-limited dives, drains.
  - **Fire:** lava rivers crossed on chains, flame-jet timing corridors, burning crate walls.
  - **Air:** fan towers, wind tunnels, sideways gusts across gaps.
- **Devices:** lever gates, switches, plates, trip-wired bombs, alcoves, bombs and powder kegs, and power-ups (taught in Training).

### New mechanic: hidden escape ladders

Hidden ladder tiles appear when the last gold is taken. The exit door stays, but where it is and how you reach it become design choices. Examples: a ladder that rises out of the floor you started on, or a short stub that completes a broken ladder.

### How a level is made

1. **Brief.** Write the idea, archetype, why the start is there, why the exit is there, each warden's role, what it teaches, the tiles used, and its difficulty target.
2. **Map.** Draw a 28×16 text map (or a bigger one when the idea earns it: see Big levels below). Procedural builders may be used to draft a shape (a pyramid, a ladder forest), but the result is edited by hand and saved as fixed data. The campaign never regenerates a level at runtime.
3. **Automated checks** (the design gate):
   - The level parses.
   - The solver can solve it.
   - The declared trick is needed. Taking it away (removing ropes, forbidding digs, removing the lever) makes the level unsolvable.
   - The bot's win rate with wardens falls in the target band for the level's position.
   - The first-3-seconds safety rule holds.
   - Pools are walled and every ladder can be climbed.
   - The level doesn't repeat the archetype or overall shape of the previous 5 levels.
4. **Review.** Claude renders the level and judges it against the criteria above, then fixes and re-checks it.
5. **Order.** Within a chapter, levels are ordered by measured difficulty, and the chapter is committed.

Generated levels move to Quick Play only.

### Big levels

A 2D map is 28×16 unless its idea needs more room. Then it can be any rectangle at least 28×16 (every row the same width); there is no upper limit. About 40×21 still fits on screen whole; anything bigger scrolls.

- **When to use one.** Only when the size is the point: a tall tower to climb (28×32), a long traverse or chase (56×20), a sprawling ruin to explore (40×24). Most levels should stay 28×16. A big level still has one idea, and the player must be able to read the problem: put the start where the first screen shows what the level is about, and don't hide the door off screen without a reason.
- **The checks.** The design gate is the same. A big level never counts as "the same shape" as a 28×16 neighbour. The solver and bot handle big maps fine (a 60×30 level solves in well under a second), but bot runs grow with the route length, so the bot's time limit grows with the map's area (`botTimeFor` in `src/levels/design.ts`; 28×16 keeps 300 seconds).
- **Controls in play.** The camera follows the runner and looks a little ahead. Hold **T** and use the arrows to look around; the whole level pauses while you look and carries on exactly where it was when you let go. **V** shrinks the whole level to fit the screen and back. **O** shows or hides the minimap in the top-right corner (terrain, gold, wardens, runner, door and the part on screen). All three are rebindable in Settings.
- **In the editor.** **New** asks for a size (28x16 is the default) and **Size** changes it. On a big level, **WASD** or the mouse wheel scrolls (Shift + wheel goes sideways), the keyboard cursor scrolls the map with it, and clicking the minimap in the corner jumps there (**O** hides it, to paint the cells under it).
- **On the contact sheet** a big level is shrunk into the same box as the others and labelled with its size.

## Iso: a separate game

Iso becomes its own mode, with its own story and progress. Nothing in it depends on the 2D campaign.

### Story (draft)

The Wardens have broken the Motherseam into four elemental cores and sealed them in vaults across four realms: Earth, Water, Fire and Air. The runner crosses the realms on foot, breaks into the vaults, and rebuilds the Lode.

### Overworld

- **One walkable iso map per realm**, connected so you can walk back to earlier realms. It uses the same movement rules as the levels: ladders, ropes and corner drops. There are no wardens on the overworld.
- **Vault entrances are doors on the map.** Walking into one starts its level, and clearing it returns you to the door.
- **There are 50 vaults per realm:**
  - about 30 on the main path;
  - about 15 side vaults behind gates;
  - 4 key vaults;
  - 1 core vault at the realm's heart.
- **Gates:**
  - **Key gates** open with keys won in vaults.
  - **Relic gates** need an ability won from a realm's core vault:
    - **Earth: Pickaxe.** Dig through cracked overworld walls.
    - **Water: Diving helm.** Cross deep water on the overworld; longer breath in vaults.
    - **Fire: Heat ward.** Walk the cooled lava paths.
    - **Air: Wind cloak.** Ride the updrafts to the sky islands.
- **Backtracking.** Side vaults in earlier realms need relics from later ones.
- **Saving.** The game remembers which vaults are cleared, which keys and relics you hold, and where you stood.

### Vault design

Vaults follow the same brief, checks and review as 2D levels, built on the game's iso rules (walkways, corner drops, ladders on wall faces, digging, triggers, bombs). Each realm's vaults climb in difficulty along the main path. Side vaults are optional challenges and can be harder.

### Iso vaults

The adventure's levels (see `docs/iso-adventure.md`). Earth, the vertical slice, has its full set of ten, in play order:

- the main path:
  - The Overlook: corner drops down three terraces;
  - The Crossroads: two sentries walking crossing tracks;
  - The Hanging Stair: a spiral of pads climbed by ladders on their faces, with hunters coming down;
  - The Crumbling Causeway: cracked causeways between nine islands, each crossed once;
  - The Ghost Bridge: an eight-second lever bridge a long run from its lever;
  - The Sunken Court: in off a spur's corner, out by the ladder the last gold brings;
- Vine Bridges, the key vault (key `earth-1`);
- The Jade Idol, a side vault behind the key gate (treasure: the jade idol), where hunters fill three pits in a causeway;
- Heart of the Mountain, the core (the Pickaxe), behind the key gate;
- The Buried Jaguar, a side vault behind a Pickaxe crack (treasure: the golden jaguar): galleries under a mesa, dug into wherever its top is brick.

- **The format** (`src/levels/iso/vault.ts`). A `DesignedVault` has:
  - `id` (unique across realms; overworld doors link to it), `name`, `realm` (`earth`, `water`, `fire`, `air`) and `kind` (`main`, `side`, `key`, `core`);
  - `reward`: a key vault gives `{ key }`, the core gives its realm's `{ relic }`, and main and side vaults give nothing; `requires` lists the keys and relics needed to reach its door (for information: the overworld enforces it);
  - the same brief as a 2D level (`idea`, `archetype`, `start`, `exit`, `wardens`, `teaches`, `needs`), with a few iso archetypes added (`corner drops`, `walkway maze`, `crossroads`, `tiers`);
  - `layers`: the map as `LevelJSON.layers`, so `layers[z][y]` is a row of x in the levelFromRows legend (`$` gold, `P` runner, `M` `B` `V` wardens, `h` hidden ladder, `*` gold on a vine...). Each layer is a side slice at one depth;
  - `channels`, `fanLens` and `items` keyed `"x,y,z"`, and `route`, `plugs` and `assists` in `[x, y, z]` cells.
- **The registry** (`src/levels/iso/index.ts`): `VAULTS[realm]` in play order (the main path first), `allVaults()`, `vaultById(id)`, and `buildVault(v)` to make the playable `Level`.
- **Drawing one.** Side slices are hard to draw by hand, so design top-down and build the layers with a script that works like `IsoBuilder` (a walkway block is brick on a stone footing; you stand on the cell above it; a ladder's top rung is level with the walkway it climbs to; a bar hangs at standing height). Print a top-down plan (the highest solid tier per cell) to review it.
- **The gate** (`test/isoVaults.test.ts`) holds vaults to the 2D bar, with the checks the two gates share in `test/gate.ts`:
  - the vault is solvable and each need is proved by taking it away;
  - the bot wins without wardens, and at least once in ten runs with them;
  - no warden can reach the start in fewer than 12 moves, and every ladder can be climbed;
  - a new archetype from the previous two vaults, and a new shape from the previous five, in the realm's order;
  - ids are unique, no two vaults give the same key, a key vault gives a key, the core gives its realm's relic, main and side vaults give nothing, a realm has one core, and every required key is given by some vault.
  The bot's time limit is `botTimeFor` on the vault's ground plan (w × d), so a sprawling vault gets longer.
- **Difficulty** (`src/levels/iso/curve.ts`). A vault's warden speed and smarts come from `vaultDifficulty(realm, index)`, the 2D ramp spread over 50 vaults a realm. `measureRealm(realm)` gives the bot's win rate with wardens (six tries a vault) for each kind. The bands are main 50-95%, key 35-80%, side 20-65% and core 15-50% in Earth, 4% lower for each later realm, with a 10% floor, averaged over each kind's vaults (warden-plug and warden-helper vaults are left out, as in 2D). A realm is held to them once it has its full set (`BANDED_REALMS`); so far that's Earth.

Map notes for iso:

- You can only drop off a corner (a cell with a drop on both axes), so the corners of a terrace are its way down. A drop that would end in the void below the level is never allowed.
- An open one-cell shaft in a floor can't be entered from the floor around it: the cells beside it are edges, not corners. A hidden ladder can rise in one, and nobody falls in before it appears.
- For the same reason a false brick only works where you'd reach it from a corner. In the middle of a walkway the edge holds you back from it.
- Vines are only grabbed along their length, at an end (or by falling onto one). You can let go sideways off a vine onto ground below, which is how a vine over an island drops you onto it.
- Blue wardens start facing east. On an L-shaped walkway a patrol paces only the leg it starts on, turning back at the bend. A patrol on a leg that runs north-south (no room east or west) paces that leg. Put the sentry on the leg where the runner meets it, or the bot waits for it forever.
- Wardens carry gold, so "take the heart's gold last, and the ladder out appears" can strand the player sealed inside while a warden still holds a piece outside. Give a sealed chamber a way out that doesn't depend on the last gold: Heart of the Mountain is left by digging through its floor into the roots.
- Wardens follow you down your dig holes. Give a cellar several cells to dig out through, so one hunter waiting below can't block the way.
- A blue sentry walks its line straight through a junction, so on a grid of crossing walkways each sentry owns one line, and the junctions are where your path crosses its track.
- The bot traps dark hunters easily on open brick (a court of brick is no threat to it), much as in 2D. Make the floor stone and put brick only where you mean the runner to dig or bury a hunter: a dais, a landing, the roof over a gallery.
- A pit in a one-wide walkway (a missing block with stone under it) is a warden plug: the cells beside it are corners, because the sides are open, so a hunter coming for you steps in and stays. So can you, and you can't climb out.
- A ghost bridge on a timed lever is a race the bot runs well only when the sentry in the way is buried first. Set the difficulty by the length of the run (a taller ladder is the easiest knob), not by more wardens.
- Cracked causeways over the void kill if you stop on them. Put a floor far below with ladders back up, so a fall costs the long way round instead of the vault.

## Order of work

1. **Toolkit.**
   - A data format for designed levels, with the brief kept beside the map.
   - The campaign loads fixed levels.
   - Design-gate checks and a difficulty measure.
   - A developer-mode contact sheet to view a whole chapter at once.
   - Hidden escape ladders.
2. **Jungle Ruins 2D**: 100 levels, one chapter per commit.
3. **Sunken Temple, Fire Foundry and Frost Spires 2D.**
4. **Iso adventure engine**: overworld map, vault doors, gates, keys, relics, saving, and a menu entry.
5. **Iso realms**: four overworlds and 200 vaults, with the story beats.
6. **Balance pass** over the whole game, using bot curves and the brief checks.

### Jungle Ruins chapters

1. **Into the Ruins.** Earth's three tricks one at a time (cracked floors, false bricks, vines), with digging and the first wardens. Done.
2. **Dig Deep.** Digging puzzles in earth: sealed pockets (the old showcase *The Vaults*, now *The Sealed Vaults*), tunnels under stone, the staircase, choosing where to dig. Done. *Down Through the Floors* repeats chapter 1's mine and was left out.
3. **Vine Country.** Rope fields, drops from vines, vines over cracked ground, climbing the canopy; includes the old showcase *Rope Drops*. Done.
4. **The Wardens' Temple.** Wardens as puzzle pieces: trap and cross, alcoves, luring, timed lever gates, and hunters filling pits ("plugs"). Done.
5. **Ruins of Old.** Picture and symmetric set pieces - an idol's face, a ladder forest, secret walls, a serpent, a gate, a reliquary, a well, a ziggurat, a lost city. A breather. Done.
6. **False Ground.** False bricks every way: trapdoors that are doors, a gold-lined bridge that lies, gold-marked trapdoors, hunters plugging trapdoors, cracks that are honest, an hourglass of false sand, a switch, a vine that marks false floors. Done.
7. **Collapse.** Cracked ground every way: a bridge that takes the hunter behind you, floors you stand on to sink through, one-pass floors, a cracked totem, a last step, a timed lever run, alcoves on the only stone. Done.
8. **Hidden Ways.** Hidden ladders, secret plates, switches in a chain, false doors, exits in sight but out of reach. Done, on the curve.
9. **The Gauntlet.** Long levels that put the whole jungle together, with more wardens. Done, on the curve.
10. **Heart of the Jungle.** Mastery, ending in the world's finale. Done, on the curve. Lesson: a warden on a floor you can't climb back to can carry its gold off for good, so on one-way descents keep wardens to floors you can still reach, or off the gold.
   - **Showpieces.** Four big levels close the chapter, after the old finale: the jungle's first warden helper, a king's guard that carries the last gold out of its sealed tomb down the shaft where the ladder to the door will rise (Tomb of Kings, 32×18); a vine sixty paces across a gorge, broken over the tree stumps, with a hunter coming the other way and more in the gorge (The Abyss, 60×19); five towers joined by cracked bridges that each carry you once, so the city is one journey out and back, and a fall is a long climb out of the drop between two towers (The Fallen City, 60×20); and the grand finale, a four-storey temple whose storeys open one switch at a time, ending in a race to the shrine's door against the priests the last gold lets out (The Lost Temple, 40×34). Done, on the curve.

### Sunken Temple chapters

0. **Into the Water.** Five wordless primers: walking on water, diving (the old intro *Deep Water*), swimming under a wall, digging into water, and breathing at a gap in a flooded tunnel's roof. Done. A drain primer can't be built: see the map notes.
1. **Into the Temple.** Water alone, gently: stepping basins, pearl diving (the old showcase), air holes, an aqueduct a warden walks over while you swim under it, a fountain, a pyramid in a flood, canal locks, twin cisterns, a cascade, and a loop through a flooded nave. Done.
2. **Down to the Water.** Water and digging: the old showcases *The Cistern* (its drain now a flooded pipe down to the hall) and *Flooded Vaults* (its ladder now stops at the flood instead of standing in it), a brick reef over a lagoon, a seawall dug as a staircase, a lighthouse dug floor by floor down to the sea, a pier, diagonal sluices, stone shelves over pools, a causeway warden to trap, and a drowned vault. Done.
3. **Ropes and Trapdoors.** Water with ropes, false bricks and hidden ladders: a rope over pools, a flooded court whose ladder comes with the last pearl, a pachinko of false pegs over a pool, a vine a warden walks while you hide in the lagoon, mirrored baths, a climb of swims and ropes, trapdoors into bathing rooms, a well that is a red herring, a door on a pillar reached the long way round, and a harbour loop home by a hidden ladder. Done.
4. **The Wardens' Baths.** Wardens and water: wells the hunters plug by standing on the water, sentries trapped above a bath they never visit, alcoves, a brick rim at a pool's lip that drowns a hunter in its hole, gold on ladders out of a bath, trapdoors that drop hunters into sealed baths, a plunge down a shaft into a pool, and a loop home by a hidden ladder. Done.
5. **Pictures in the Water.** A breather of set pieces: a whale (in by the tail, down the blowhole, out of the mouth), a lotus pond, a step well, a galleon with a flooded hold, a temple bath, a kelp forest, a sea serpent, twin bridges, fishing nets and an octopus. Done.
6. **The Water Lifts.** Harder combinations and water's twist: a pipe holds its water at any height, so a swim can carry you up a storey. Three lifts up the temple, a lift out of a sealed pool, trapdoors down and lifts up, a spring under a court with a hidden way out, plugged wells, a drowned passage with one breath of air, shelves whose lifts lead back, ropes over pools, drowning rims on two floors, and a loop home up the great lift. Done.
7. **Deep Water.** Harder combinations on the steep curve: one breath end to end, a gold rush over pools, drowning rims against two hunters, a hunter that carries the gallery's gold down to you, a staircase dug beside the wardens, mirrored halls of sentries, trapdoors that take hunters, a moated keep, a flooded mine with a lift home, and a loop home by rope. Done.
8. **Hidden Ways.** Secrets in the water: a switch that clears a drowned gate, a lever that opens one for eight seconds, a ladder rising out of a flooded cistern, a spring that goes nowhere and a plate that opens the way, a lift capped by phase blocks, an anchor whose ladder home comes with the last pearl, a switchback climb, two keys in two wells, a pearl on a hidden plate, and a loop home into a closet by the door. Done.
9. **The Gauntlet.** Long levels mixing everything: a cracked walk over a flooded gallery, a descent by trapdoor, dig and rope, a rope over a deep trench, a pyramid of pools, sealed vaults in a flood, a tower of lifts, a race of wells, a brick reef, a diagonal of sluices, and a loop from under the door through the crypt and over the roof. Done.
10. **Heart of the Temple.** Mastery and the finale, with three warden helpers made for water: a hunter that carries the last gold down off its ledge and across a pool to you (Over the Water), a sentry that walks a sealed reservoir and opens your sluice by crossing a hidden plate on its rim (The Ferryman), and a hunter that crosses the plate on its gallery on its way to you over the lagoon (The Sluice Keeper); then a relay of eight-second levers, a labyrinth of lifts, a drowned nave breathed in niches, cracked lids over a cistern, a kelp forest of ladders, a stair of long lifts, and the heart itself, walled by four phase blocks whose keys are four pearls on hidden plates. Then four big showpieces to close the world: The Long Aqueduct (56×20), three screens of locks and broken spans; The Tall Cistern (28×32), five storeys of water lifts; The Sunken City (48×20), towers on arches round a palace opened by a pearl; and the grand finale, The Drowned Temple (40×28), down through every floor a different way - one of them an eight-second lever gate at the bottom of a pipe - and home up the hidden stair. Done.

### Fire Foundry chapters

0. **Sparks.** Five wordless primers: a chain over lava, a jet, letting go onto an island, a rope that burns, a bridge that burns. Done.
1. **Into the Foundry.** Fire alone, gently: chains over lava (the old intro *Lava and Jets*, and the old showcase *Chain Gang*), jet crawlways, a kiln whose crate door burns open, a climb past jets, a crucible, a gantry of hanging ladders, a descent through hot floors, a lava hall with an escape ladder, and a loop through the foundry. Done.
2. **Forge Floors.** Fire and digging: lava pipes slung under bricks (the old showcase *Forge Floors*), sealed vaults over a chain (the old showcase *Furnace Vaults*), hatches dug while standing on a jet, tunnels under lava moats, an anvil, a staircase past veins of lava, twin furnaces, a quench tank with an escape ladder, a causeway over lava where a hole is a trap for hunters and death for you, and a smelter of shelves and pipes. Done.
3. **Chains and Trapdoors.** Fire with the classic tricks: trapdoors that drop you onto chains over lava, a rope a jet sets alight and one that never burns, a lever bridge over a lava river, a hoist up to a hanging door, a chandelier, a field of trapdoors over chains, a crate bridge that burns while the long way waits below, a stair of chains, a night shift round the works, and the foundry gate. Done.
4. **The Wardens' Forge.** Wardens and fire: wardens that carry gold off the jets of a crawl, kilns whose crate doors burn open one after another to let hunters out, alcoves where a hunter forgets you and walks into the flames, hunters on chains over lava, a lure where a burned hunter goes straight home, thieves on ladders of gold, a chimney with hunters coming down, a hall of jets used as a weapon, a switch that opens the vault and the hunters' cage together, and a round of the whole forge. Done.
5. **Forge Pictures.** A breather of pictures built from the foundry: a hearth with its chimney and grate, a bell hanging from its beam, a stack of ingots, a face in the furnace wall, a pour of chains, a forge hammer with a gallery in its head, a ladle, two furnaces whose doors burn open together, a curtain of chains, and a phoenix rising from the jets. Done.
6. **Burning Ground.** Harder combinations and fire's twist: a fuse of crates burning down to a pen of hunters, a timed bridge that drops the hunter on it, hatches between jets with hunters on the floor, hunters as paving in the pits of a causeway, vaults over pipes of lava, a trapdoor field with hunters falling after you, a race for gold on the chains, a pit with the last ladder, staircases with a hunter coming down behind, and the furnace's heart. Done.
7. **Open Flame.** Fire's twist: slag crusts over lava that break under you but carry wardens, a brick kiln with jets set under its floors, vents that burn up through any hole dug over them, a hunter that carries gold over the lava to you, trapdoors that drop you onto jets, ladders whose feet stand in the flames, a hunter that raises a bridge by crossing the plate on its ledge, a crate floor lit by a jet that burns away under the hunters on it, stairs of crust, and a round of the works. Done.
8. **Hidden Ways.** Doors in the furnace walls that are false bricks, a hunter in a kiln who fetches out the gold as its crate door burns, a plate hidden under a piece of gold that raises a bridge for you and the hunters alike, a switch that drops the hunters' pen into the lava as it raises your bridge, a stair to the wrong door, a chimney swept from the top, a hidden plate only a hunter can walk on, rooms joined only by false bricks, a pit whose escape ladder rises through a jet, and the hidden forge. Done.
9. **The Gauntlet.** Long mixed levels: a shift down three floors of chains, crusts and vents, a run of vents and open jets with hunters, two runs of chain pouring down to a crust, a maze of stone rooms in three storeys joined by false bricks, two lever bridges with hunters on the island between, a round of the slag works home up a hidden ladder, a furnace tower climbed against hunters, thieves on ladders of gold over jets, a casting line of trapdoors onto chains, and the crucible heart. Done.
10. **The Master Forge.** Mastery and the finale: a drop forge whose press comes down on whoever is under it, a pyramid of brick in a moat of lava, cooling racks a body high where an alcove is the only way past a patrol, a bridge of crusts and stone piers with a patrol pacing it, brick shelves over vents where you dig only over the gaps, a chain the jets fire up through, three kiln doors on a lever that crush whoever is in them when they shut, two halls mirrored (one crossed on chains, one on crusts), and the master smith's round of four workshops, whose switch opens the door as it brings the press down. Then three big showpieces: a lava river under a crane rail with a hook ladder down to every pier (40×21), the inside of a blast furnace climbed from the casthouse to the charging floor (28×28), and the grand finale, the whole foundry, ending in a run from a lever to the strong room before its doors shut (40×21). Done.

### Frost Spires chapters

0. **First Breath of Wind.** Five wordless primers: riding an updraft (the old intro), stepping off a stream at any height, walking into a headwind, an air bridge over a gap, and a stream that catches a fall. Done.
1. **Updrafts.** Wind alone, gently: updraft ledges (the old showcase), sky bridges, a wind stair, a freefall caught by streams, wind columns, twin spires, tailwind tunnels, a wind pyramid, a door dropped onto from above, and the Ice Spire. Done.
2. **Into the Ice.** Digging, with the wind for a ladder: the Spire (the old showcase), ice vaults with chimneys, wind wells, a snow sentry in a gale, permafrost staircases, a cellar fan, twin cellars, cornices, an ice-step channel, and the Glacier round trip. Done.
3. **Ropes in the Wind.** The wind with the classic tricks: the updraft rope (the old showcase), kite strings between streams, a snowfall pachinko through false ice, a climb of cracked ledges, two ways up, a gale hall of three bays, trapdoor wells marked by ropes, a frozen well with a hidden ladder, a brittle bridge, and the Storm round trip. Done.
4. **Riders on the Wind.** Wardens and the wind: a lift lure, a gale causeway the hunters plug, gale gates, twin lifts, snow hides, a hunter's draft, snowdrift pits plugged by hunters riding down, tunnels into the gale, sentry spans, and the Wind Riders. Done.
5. **Wind Pictures.** A breather of pictures and mirrors: a windmill, a snowflake, an ice funnel, a kite, wind chimes, a pine wood, a storm cloud, an igloo, a skating rink, and a hot-air balloon. Done.
6. **Hollow Ice.** Harder combinations and the wind's twist - false ice lets the wind through, so a stream shows which ice is hollow: hollow floors, thin ice, a cold lure, crosswinds, a hollow stair, an ice block with a hidden chimney, a glacier stair, the thaw, snow blind, and the Hollow Spire. Done.
7. **Gale Force.** Harder combinations with the wind as the hunters' road: a gale bridge, an overhang over a hunters' hall, a shared lift, a gale run, black ice, downwind, a crevasse run, twin gales, an updraft ambush, and the Eye of the Storm. Done.
8. **Hidden Draughts.** Hidden ways in the wind: switches and secret plates that open the phase-block caps on updrafts, ladders that appear where a stream gives out, false floors that only go down, and doors in sight but out of reach - wind valves, the wind's ladder, hidden rungs, a secret draft, the high door, a hidden bridge, the long way down, secret vaults, twin valves, and the Frozen Key. Done.
9. **The Gauntlet.** Long levels mixing everything the wind has shown, with hunters at every turn: an avalanche, a gauntlet of gales, the iceworks, a hunters' harvest, a whiteout run, a storm front, the long climb, twin towers, frozen cellars, and the Heart of the Spire. Done.
10. **Top of the World.** Mastery and the finale, with the first warden helpers: a hunter that carries the last gold down to you (Gift of the Wind) and one that opens the valve by crossing a plate you can't reach (The Warden's Key); then summit bridges, black ice, a deep freeze, a gale cathedral, a hunter's spiral, a whirlwind, ambush peaks, and the Summit; then four big showpieces to close the world: Thunderhead (40x24), the Gale Road (56x16), the Sky Expedition (56x20), and the grand finale, Crown of Frost (28x32), where the eyrie's hunter opens the spire's valve and brings down the crown. Done.

## Map notes

- Text maps use the levelFromRows legend, plus `h` for a hidden ladder, `*` for gold on a vine, `&` for gold on a chain and `+` for gold on a ladder.
- The solver counts a cracked floor as floor, so a level that needs one twice is only caught by the bot. Every designed level must pass the bot with and without wardens.
- Wardens need brick under them somewhere on their beat, or the only answer is to dodge them.
- A hidden ladder's shaft is open air before it appears. Keep it off the paths a player walks, or it becomes an early way down.
- Digging is diagonal only: a two-wide brick column can't be dug down more than two layers. Deep digs need open cells to step into (channels, chambers).
- Every one-way drop needs either a way back up or to come after everything above it.
- Warden plugs: a dark hunter walks into a one-wide pit and stays there as a floor. Levels built on that list their `plugs`; the gate proves the level needs them, works with them filled, and that the hunters fill them while the runner waits at the start. So the start must be where the hunters can see you. Keep gold off the hunters' path, or they carry it into the pit.
- Warden helpers: a warden can bring you gold you can't reach (it picks gold up as it passes, and drops it somewhere you can reach, or above a hole it falls into), or step on a plate you can't reach. Levels built on that list their `assists`: the `gold` pieces and `plates` the wardens deliver, where the runner `wait`s, and optionally a side to keep a hole `dig`ged while waiting. The gate (`test/assists.ts`) proves three things: the map as drawn can't be solved and every named piece and plate is out of the runner's reach; with the runner waiting, within 60 seconds every named plate has fired, every named piece has left its spot, no warden is still carrying, and the map as it then stands can be solved; and the bot, playing on from that moment, wins one of ten runs (a two-stage scripted playthrough, because the bot can't plan for a delivery that hasn't happened). Like plug levels, they're left out of the curve average. Hunters don't wander off ledges while you hide, so a carrier is a hunter coming for you: give the runner a brick floor to trap it on, and the gold drops above the hole.
- Wardens climb ladders and use vines too: a vine is not a safe place from a hunter that can reach its ladders.
- Gold must be somewhere you can stand or hang: the solver doesn't count gold you only fall through.
- Draw big shapes (rooms, mouths, causeways) before the ladders that pass through them, or they erase the rungs.
- A phase block that appears where someone stands crushes them, so a press or a door on a lever is a weapon. But the solver only proves the map with every trigger fired once, so a press must never be needed up after it has come down.
- A crust is for crossing, not for going down: once one breaks, any gold above it hangs over a gap, and the bot stops on crusts. Keep gold off crusts that wardens can reach.
- A patrol walks over alcoves and ladders and turns only at walls, ledges and fire. If you break the spans on both sides of a short pier with a patrol on it, it never leaves.
- Crates connected to fire are walls to the solver, so a room you can only get into by burning its door can't be proven: give the gold behind burning crates another way in.
- False bricks split a floor into islands you can't walk between; every island needs its own way in and out.
- The solver fires each trigger once, as if at the start: a puzzle that needs a switch thrown midway ("use this bridge, then trade it") can't be proven, so don't build one.
- Wardens need brick under their beat or a way around them; on stone they can only be dodged, which a narrow walkway doesn't allow.
- An unmarked trapdoor in a walkway splits it unless there's a way back up on both sides of it.
- A warden-plug pit must be the cell in the walking line itself, with solid under it; a pit below a false brick leaves you sunk one step down.
- Water only flows down, or sideways where it will fall or is pressed from above, so it never levels out. With pools walled (the gate's rule) the only diggable gap is a wall's top brick at the waterline, and only the cell beside it pours out: a pool can't be drained. The old showcase *The Cistern* drained through a permanent gap, which the gate rejects.
- You can only enter water from its surface: a cell beside or below water must be solid. Air pockets are cells above the waterline (gaps in a flooded tunnel's roof). Climbing out of water needs ground level with the surface, since you can't climb up from a surface.
- The solver ignores breath; the bot dives with a full breath and heads for the nearest air with about 2 seconds left. Keep every stretch under water to about 10 cells between airs.
- Wardens walk on water as if it were stone and never dive. But the bot waits under water while a warden is near its way up, and waits to catch its breath at the surface whatever is coming, so it drowns or is caught where a warden's beat crosses the air it needs. Keep hunters away from water, and keep patrols' beats off the only air.
- Gold a warden puts down (dying, trapped, or just dropping it) stays where it lands if the runner can get there and live; otherwise it goes back to where that gold was first laid. A dead warden always comes back at its own start, waiting if you stand next to it, so a warden you've dealt with can reset a challenge. On one-way floors, wardens that pick up gold can still send it back to a floor you've already broken: keep their beats off the gold (Earthquake's wardens moved to the unbreakable bottom floor for this).
- A hole dug in brick right over water is a trap for the runner: you land on the surface in it and can't climb out (only dive), and the bot doesn't dive out. Put stone under brick that wardens will be trapped on.
- A false brick can't border water (it isn't solid), but one directly over a pool is fine: it drops you onto the surface. Like a gap, it can't be walked past, so a floor with one in it ends there.
- Every ladder needs open air above its top rung (the campaign test climbs each one past its top): don't run a ladder up to row 0 or up under a stone ceiling.
- Brick with air under it is the way into a sealed cistern: an air cell under the floor is both the place you dig in and the place you breathe.
- Wardens can be lost to water three ways. A well one cell wide with water at the bottom is a warden plug: a hunter falls in and stands on the water, and a runner who falls in can only dive. A false brick over a sealed bath drops a chasing hunter in for good. And a pool's brick rim at the waterline with a dry shaft under it (the column beside it one deep) pours its lip into a hole dug there: a warden in that hole can't climb out and dies when the brick comes back. The bot never plans any of these, so each level must also be winnable by ordinary trapping.
- Water lifts: since water never levels out, a walled pipe can hold its water at any height. Swim down into one end and come up the other, a storey or more higher, where its top cell sits in a floor. Lifts go both ways, so they open every floor they join, and a warden standing where one comes out holds the runner under.
- Triggers and water: a phase block can wall a pool (it is solid while on); switched off it is an air cell water won't flow into, so a gate in a drowned tunnel opens as a breath of air. A plate under a pearl fires when you swim into the pearl's cell, and wardens can't swim, so it is the runner's alone. Keep ladders from ending under a phase block: the campaign's climb test runs with every trigger untouched.
- Cracked floor over water is a soft trap: it gives way under the runner only, and the water breaks the fall.
- On the steep curve, wardens near water make the bot's result close to all or nothing: a hunter or wanderer that can reach a surface the bot needs usually means it never wins, and blue sentries on dry brick rarely stop it. Levels land between by numbers of sentries on the brick where you come up, not by hunters.
- Standing on a cracked floor you can sink through it: the solver knows; the bot only does it when nothing else gets it on.
- The bot plans as if cracked floors last, so it can spend them in the wrong order. Where the order is the puzzle, give the level a `route` (gold to take, and places to stand, in order): the reference solution the bot follows to prove it. Better still, lay each floor's gold so it all lies one way from wherever you land.
- Every ladder needs an open cell above its top rung, or the climb test fails; in a one-cell-high crawl, open a notch in the roof over the ladder.
- The bot plans as if hidden ladders were already there, so an escape-ladder level with gold outside the pit needs a `route`.
- Fire: alcoves in a one-high crawl let blue wardens walk past you; without them a patrol in a crawl is a wall the bot can't get by. A crate door is a timer you can read: wood burns from one crate to the next, so a door twice as thick holds about twice as long. A hunter burned by a jet comes back at its start, so a jet next to a warden's start resets it at once.
- Fire: the bot pulls a timed lever and then follows its plan as if the bridge stays, so keep a lever bridge to one crossing on the way out (put the door beyond it) rather than a round trip back over it. A one-cell pit with stone under it in a causeway over lava is a warden plug the gate can prove; floors between trapdoors need to be stone, not brick, or digging makes the trapdoors unnecessary.
- Fire: a jet under a brick floor is blocked by the brick, but a hole dug over it is a chimney: the next burst fills the hole and the cell above, killing a warden trapped there. A carrier whose way down is a chain over lava drops straight off it into the lava (a hunter steps down toward a runner below); give it a stone walk that ends in the air right over the hole the runner keeps dug, so it falls into the hole with the gold and never has a floor to drop it on first.
- Fire: the bot deadlocks when a hunter waits under the spot it must drop to (a trapdoor, a chute, a hole), and dies when a blue warden paces where it lands; on one-way floors, put hunters where they come to you sideways, not below the drop. A crust it has to stop on (gold on it, or a warden blocking the way across) drops it into the lava, so keep gold and wardens off crust floors.
- Air: a side fan only pushes someone standing still and changes walking pace (slower into it, faster with it). A falling runner is never carried, so a gust can't take you over a gap, and the solver ignores side wind. Bridges over gaps are up-fans whose streams reach the walking line.
- Air: an updraft is two-way like a ladder (you can sink in it), and falling into one stops the fall. A catch that should be one-way must top out below the ledge you fell from, with its sides walled where you mustn't step off.
- Air: false bricks are passable, so an updraft rises straight through them (sim and solver agree). A stream through false ice is a lift through a floor that looks solid; false ice with no stream under it is a trapdoor.
- Air: a phase block over a fan is a valve. Opening it with a switch or plate lets the stream rise on through, and the solver sees it (it fires each reachable trigger once).
- Air: keep fans out from under brick you might dig or cracked floor. In the game a stream rises through a hole; the solver doesn't know.
- The bot struggles with a blue patrol in a one-wide corridor (it runs out of time) and can deadlock standing on a warden's head after a drop beside it; move the warden rather than accept a level the bot can't show is fair.
- A warden drawn on a vine (`B`, `M`, `V`) leaves a gap in it: the warden's cell is air. Start wardens on floors.
- A carrier drops its gold after 6-22 steps, often before it reaches your hole, and gold dropped where the runner can't get to goes home. The hole you keep dug between you and the carrier cuts you off from everything beyond it, so give the runner a way round to where the carrier lands (Tomb of Kings has a vine over the tomb roof), and put the runner on the side the hunter heads for first, or it dithers.
- A ghost-block cage at the top of a ladder has to cover the cell above the top rung as well: standing on the top rung you can step sideways a row higher. Wall the whole storey, or put blocks on both rows.
- Hidden ladders appear for wardens too: hunters sealed in a room with a hidden ladder out stay there until the last gold is taken, then come for you (The Lost Temple's priests). Unlike a cage opened by a switch, that release comes after everything else is done.
- Opening a gate releases whatever is behind it onto the switch you just pulled. On stone, with nowhere to dig, the bot dies there every time; keep hunters out from behind gates, or give brick where they come out.
- In a big level a fall should cost time, not the level: give every drop a way back up (The Fallen City has a ladder up each side of every gap between towers, to the ends of its lowest bridge). A cracked bridge only breaks where the runner has stepped, so what is left of it still holds its gold from the other end; check every partial break, not just the whole bridge gone. The bot can't plan for broken bridges, so give such a level a `route`. Hunters that follow you over a cracked bridge fall with it, and climb out the same way you would.

## Progress

- [x] Audit and research
- [x] Walled pools (d32f0f6)
- [x] 1. Toolkit (b05ec98)
- [x] 2. Jungle Ruins 2D (5 primers + 100/100 + 4 showpieces; on the curve)
- [x] 3. Temple (5 primers + 100/100 + 4 showpieces), Foundry (5 primers + 99/100 + 3 showpieces; chapter 10 has 9 regular levels), Spires (5 primers + 100/100 + 4 showpieces)
- [ ] 4. Iso adventure engine
- [ ] 5. Iso realms (0/200)
- [ ] 6. Balance pass
