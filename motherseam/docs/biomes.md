# Biome briefs

Each 2D world ("biome") gets about five wordless primers, then ten chapters of ten designed levels. This is the brief for designing one. Read `docs/level-design.md` first (the criteria, the archetypes, the curve, and the map notes, which record everything the first chapters taught). Jungle Ruins (`src/levels/jungle/`) is the finished reference: match its quality, its briefs and its voice.

## How every biome works

- **Primers (chapter 0).** About five tiny levels, one element mechanic each, with nothing to lose: every fall has a ladder back, and nothing can kill you unless the lesson is the hazard itself. There is no hint text anywhere; the level teaches by its layout. See `src/levels/jungle/ch00.ts`.
- **Unlocking.** The next biome opens after this one's primers and first two chapters (25 levels). So the primers and chapters 1–2 must teach every skill the next biome takes for granted.
- **Chapter arc.** This mirrors Jungle's arc; adapt the themes to the element.

  | Chapter | Role |
  |---|---|
  | 1 | The element alone, gently: one idea per level, each a little richer than its primer |
  | 2–3 | The element combined with classic skills: digging, ropes, false bricks, hidden ladders |
  | 4 | Wardens and the element: hunters that drown, burn or ride the wind; wardens as puzzle pieces |
  | 5 | Breather: picture and mirrored set pieces built from the element |
  | 6–7 | Harder combinations and the element's twist |
  | 8 | Hidden ways: hidden ladders, secrets (plates, switches), exits out of reach |
  | 9 | Gauntlet: long levels mixing everything |
  | 10 | Mastery and the biome's finale |

- **Difficulty.** `src/levels/curve.ts` sets each chapter's band; later worlds sit 4% harder per world. Measure with `measureWorld('<id>')`. Raise difficulty with more wardens at once, longer routes and combined tricks, not by swapping in dark hunters (the bot traps those easily). Within a chapter, later levels are harder.
- **Old levels to keep.** The biome's existing intro and three showcases in `src/game/tutorials.ts` (`ELEMENT_INTROS`, `SHOWCASE`) are good hand-built levels. Fold them into your chapters as designed levels with briefs (rewrite them to 28 × 16 if needed, strip any hint text). Don't drop them unless one truly duplicates another level; if you do, say so in the chapter commit.

## Water: Sunken Temple (`water`, theme `temple`)

- **Mechanics.**
  - Water `~` is swum in any direction.
  - Its surface can be walked across.
  - Breath lasts 5 seconds under water and refills in air. Wardens drown too.
  - `%` is gold under water.
  - Water flows into open cells and dug holes, and pours out of any gap. Pools must be walled; a drain is a deliberate gap.
  - Water touching lava turns the lava to stone.
- **Primers.** Swimming; walking a surface; a dive for gold within one breath; digging into water from above; a drain.
- **Element ideas.**
  - Breath-limited routes, with air pockets on the way.
  - Flooded vaults.
  - Aqueduct channels.
  - Drains that empty a chamber when you dig them.
  - Wardens that drown chasing you.
  - Pictures: a fountain, a temple bath, a whale, a ship.

## Fire: Fire Foundry (`fire`, theme `foundry`)

- **Mechanics.**
  - Lava `L` kills, and so does falling into it.
  - Chains `=` are metal and never burn. Vines and ropes `-` and wood `W` catch fire next to fire and burn away (2.2 s).
  - Flame jets `J` fire upward on a 3.2 s cycle (1.2 s on).
  - The solver treats anything that can burn as unreliable.
- **Primers.** Crossing lava on a chain; timing a jet; a wooden floor that burns away; a rope that burns (so take the chain).
- **Element ideas.**
  - Lava rivers crossed on chains.
  - Jet corridors timed like a dance.
  - Burning bridges as one-way routes.
  - Wood walls that burn open.
  - Forges and furnaces as pictures.
  - Cooling lava with water (a few cells of water from a vat).

## Air: Frost Spires (`air`, theme `frost`)

- **Mechanics.**
  - Fans blow: `^` up (an updraft elevator), `<` and `>` sideways. Each has a stream length, set with `fanLens` keyed `"x,y"` (default 6).
  - An updraft carries you up while you're in its stream.
  - A side fan pushes you along a corridor, and can push you off edges or across gaps.
  - The solver and sim compute wind the same way (`computeWind`).
- **Primers.** Riding an updraft; a side gust across a gap; leaving a fan's stream at the top; walking against a gust.
- **Element ideas.**
  - Fan towers.
  - Wind tunnels.
  - Gusts that carry you over pits you can't otherwise cross.
  - Fans that carry wardens too.
  - Updrafts as one-way lifts.
  - Pictures: a windmill, a kite, a storm.

## How to build a chapter

1. **Plan the chapter.** Ten levels, each with an archetype different from the two before it, in the chapter's role, ramping within the chapter.
2. **Draw each map** as 28 × 16 rows in the levelFromRows legend. A level whose idea earns the room (a tall tower, a long traverse, a sprawling ruin) can be bigger: any rectangle at least 28 × 16 (see "Big levels" in `docs/level-design.md`). Keep most levels 28 × 16.
   - `@` stone, `#` brick, `H` ladder, `-` vine or rope, `=` chain, `X` false brick, `C` cracked floor, `L` lava, `~` water, `W` wood, `J` jet;
   - `^` `<` `>` fans; `G` `g` phase blocks on and off; `K` lever, `k` switch, `T` plate, `s` hidden plate; `O` alcove;
   - `h` hidden ladder;
   - `$` gold, `%` gold under water, `*` on a vine, `&` on a chain, `+` on a ladder;
   - `P` runner, `E` door, `M` dark hunter, `B` blue patrol, `V` purple wanderer.

   Write the brief: `idea`, `archetype`, `start`, `exit`, `wardens` (if any), `teaches`, `needs`. Use `route` or `plugs` where they're needed (see `src/levels/design.ts`).
   For a level where a warden has to help - carry down gold the runner can't reach, or step on a plate the runner can't reach - list it in `assists` (`gold`, `plates`, and where the runner `wait`s, optionally keeping a hole `dig`ged beside it); `test/assists.ts` proves the help is needed, delivered and enough to win.
3. **Put the chapter in `src/levels/<theme>/chNN.ts`**, exporting a `Chapter` in the same shape as Jungle's, and register it in `src/levels/index.ts` under the world's id.
4. **Check it.**
   - `npx vitest run test/designed.test.ts` is the design gate.
   - Measure the curve with `measureWorld`.
   - Look at the chapter on the contact sheet (developer mode, level select, V) or print the maps.
   - Fix and re-check until every level passes and the chapter sits in its band.
5. **Run the whole suite** (`npx vitest run`). Commit only when every test passes: one commit per chapter, in the same style as Jungle's.

**Don't change core mechanics** (sim, solver, bot, rules). If a design needs something the game can't do or prove, design around it, or stop and report it.
