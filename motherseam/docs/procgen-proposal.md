# Generated levels worth keeping: a proposal

*2D side view only. Research and measurements from 2026-11-17. Nothing in the repo was changed.*

## Recommendation

Build a **generate-and-test pipeline whose filter is the same design gate the hand-made levels pass**, and feed it from **archetype generators** rather than from one room grid.

1. Move the checks in `test/designed.test.ts` into a library module (`src/core/gate.ts`). The test and the generator then share one definition of a good level.
2. Generate **intent first**. Each level picks an archetype and a flow (descent, climb, round trip, escape ladder, out of reach). The flow decides where the start and the exit go. Each warden gets a job (guard, hunter, patrol, plug), and its job decides where it starts. This is the direct fix for "the exit is always at the top with a warden on it".
3. Fill the inside of each archetype with **set pieces mined from the ~380 designed levels**, placed Spelunky-style. The same set pieces scale up to large maps on a path of chunks.
4. For each press of Generate, make several candidates in a **Web Worker**, gate them cheaply first, and **score the survivors** for quality and novelty. Keep one or two levels generated ahead, so the button feels instant.
5. **Save** a level into the existing My Levels list as full level data, with its seed, options and brief. **Share** it with a short seed code, or with the existing export for a link that never breaks.
6. To carry on past the hand-made levels, run the same pipeline **offline** (overnight, MAP-Elites style), review the best results, and ship them as fixed "Beyond" chapters. The campaign then keeps its rule that it never generates a level at runtime.

Skip Wave Function Collapse and other learned models as the core method. Use BSP only to split large maps into regions, and cellular automata only for organic silhouettes.

## 1. What's there today

**How `generate()` works.** It tries up to 80 times. The first 60 attempts use `buildRooms`, which is a 4 × 3 grid of 6 × 5 rooms from `rooms.ts` joined by four ladder shafts. The last 20 use the older open-floor builder, `buildSide`. `placeItems` adds the exit, the wardens and the extras. A level is kept when `puzzleStats` meets `puzzleTarget` and the bot finishes it **without wardens**.

**What it does well:**
- It is seeded and deterministic.
- Every level is solver-proved and played through by the bot.
- `badSlots` proves that each dig or lever room really needs its trick. This is a small ablation check, the right idea.
- Pools are walled.
- Wardens start at least 14 graph steps from the runner.
- It is fast: a median of **9 ms** per level.

**Why it felt repetitive.** I measured 120 side levels: 4 themes × 3 difficulties × 10 seeds (`scratchpad/measure/gen.mts`). The causes are in the code.

| Finding | Measured | Cause in code |
|---|---|---|
| The start is always on the bottom band | 120/120 on row 13 | `stamp()` puts the runner on row `ROOMS_H - 3` |
| The exit is on the top row | 87/120 (73%); 23 more on the bottom row | `exitSpot()` takes the highest candidate row |
| A warden starts within 7 cells of the exit | 56/120 (47%) | Warden candidates are sorted by `y`, top first, which is the exit's band |
| The bot never wins with wardens (0 of 10 runs) | 41/120 (34%) | The generator only checks the bot without wardens; the design gate needs at least 1 win in 10 |
| Bot win rate with wardens at difficulty 0.2 / 0.5 / 0.8 | 0.67 / 0.42 / 0.21 | Hard levels are often unfair rather than clever |
| Solid-shape likeness between consecutive levels | median 0.61; only 4/119 over the gate's 0.75 | The gate's likeness metric misses the problem: the rooms differ, but the skeleton (3 bands, 4 shafts, climb bottom to top) never does |

So every generated level has the same story: climb from the bottom, through rooms with tricks in them, to a door at the top that wardens guard. There are also other limits:
- There are only 19 room types, and filler rooms take a third of the map.
- There is no archetype or brief.
- Ropes, fans and hidden ladders are never proved to be needed.
- Hidden ladders, plates, switches and water lifts never appear, although the hand-made worlds lean on them.
- `puzzleStats` gives credit for dead-end "trap" cells, which can reward bad layouts.
- The grid is fixed at 28 × 16.

`docs/level-design.md` already records that shuffling the start and the exit was tried and rejected. The fix is to give the start and the exit a *reason*, not to randomise them.

## 2. Candidate approaches, judged for this game

Ratings are high (H), medium (M) or low (L). "Our checks" means how well the approach uses our solver, ablation and bot.

| Approach | Quality | Variety | Browser speed | Effort | Our checks | Verdict |
|---|---|---|---|---|---|---|
| Generate-and-test, with the design gate as the filter | H (only as good as its source) | Same as its source | H | L | Uses all of them directly | **The backbone** |
| Archetype-driven parametric generators | H | H across archetypes | H | M per archetype | Each archetype declares its `needs`, so ablation proves them | **Core source** |
| Room or set-piece library mined from our designed levels (Spelunky-style) | H (hand-made pieces) | M–H | H | M | A local solve proves each piece's trick | **Core source**, and the way to big maps |
| Lock-and-key or mission-graph planning (Dormans) | M–H for device levels | M | H | M | The solver's "fire reachable triggers" already models it | **Use small**: for levers, plates, phase blocks and escape ladders |
| Evolutionary search or quality-diversity (MAP-Elites) | H | H by design | L live, fine offline | M | The gate is the feasibility test; the bot gives difficulty | **Offline only**: for campaign packs and tuning |
| Wave Function Collapse trained on our levels | L–M | M (only local texture) | M | M | Fights them: most outputs fail | **Skip as core** |
| BSP or cellular automata (dungeon methods) | L alone | M | H | L | Indifferent | **Helpers only** |

Notes on each approach:

- **Generate-and-test.** This is the search-based PCG pattern in its simplest form (Togelius et al., "Search-Based Procedural Content Generation: A Taxonomy and Survey", IEEE TCIAIG 2011; the [PCG book](http://pcgbook.com/), chapter 2). It is cheap for us because our checks are fast (section 4). On its own it only filters; it adds no quality.
- **Archetype generators.** The corpus shows what to build first. The most common archetypes across the 380 designed levels are:
  - mirror (25), picture (24), round trip (22), descent (20), climb (20);
  - rope field (17), gold race (16), escape ladder (14);
  - staircase, out of reach, false floors and crumble bridges (11 each).

  Each generator outputs a map *and* a brief (idea, start, exit, wardens, needs), so it gets the same gate as a hand-made level. Rhythm and "beat"-based platformer generators show that structure-first builders read as designed (Smith et al., "Launchpad: A Rhythm-Based Level Generator for 2-D Platformers", IEEE TCIAIG 2011).
- **Mined room library.** Spelunky lays a guaranteed path through a 4 × 4 grid of rooms, then fills each room from hand-made templates with random parts ([Kazemi, "Spelunky Generator Lessons"](http://tinysubversions.com/spelunkyGen/); Derek Yu, *Spelunky*, Boss Fight Books 2016). Our 380 levels are a much richer template source than 19 rooms. Cut out their set pieces (sealed boxes, staircases, cisterns, chain crossings, fan towers), tag each with its theme, its needs and its entry and exit sides, and check each one alone with the solver. This is also the natural route to 56 × 32 maps and beyond: a macro path of chunks.
- **Mission graphs.** Dormans splits a level into a *mission* (a graph of locks, keys and goals) and a *space* that carries it out (Dormans, "Adventures in Level Design: Generating Missions and Spaces for Action Adventure Games", PCG Workshop 2010; [Boris the Brave on *Unexplored*'s cyclic generator](https://www.boristhebrave.com/2021/04/10/dungeon-generation-in-unexplored/)). A full grammar is overkill for one screen. A three-to-six node mission is the right shape for device levels, for example:
  - lever, then a gate, then gold, then a hidden ladder;
  - plate, then a phase block, then a water lift.

  There is one limit: the solver fires each trigger once. Missions that trade a bridge midway can't be proved, so don't generate them (see the map notes).
- **MAP-Elites.** It keeps the best level in each cell of a feature grid, for example archetype × difficulty band × size × element ([Mouret & Clune 2015](https://arxiv.org/abs/1504.04909); [Gravina et al., "PCG through Quality Diversity", CoG 2019](https://arxiv.org/abs/1907.04053)). It has been applied to Lode Runner itself ([Steckel & Schrum, "Illuminating the Space of Beatable Lode Runner Levels", GECCO 2021](https://people.southwestern.edu/~schrum2/SCOPE/steckel.gecco2021.pdf)). It needs thousands of evaluations, so it is too slow for one click. It is ideal overnight in Node, for building fixed packs and for finding which generator settings give variety.
- **WFC and learned models.** WFC copies local tile patterns ([Gumin, WaveFunctionCollapse](https://github.com/mxgmn/WaveFunctionCollapse); Karth & Smith, "WaveFunctionCollapse is Constraint Solving in the Wild", FDG 2017). What makes Lode Runner levels work is global: dig timing, one-way drops, an exit you reach only after the last gold. Lode Runner research bears this out:
  - An autoencoder trained on Lode Runner levels made "nice-looking levels that mostly cannot be solved" ([Thakkar et al., CoG 2019](https://doi.org/10.1109/CIG.2019.8848076), as reported in [Bhaumik et al., "Evolutionary Level Repair", 2025](https://arxiv.org/abs/2506.19359)).
  - Path-based LSTMs need repair passes too ([Sorochan et al. 2021](https://arxiv.org/abs/2107.12532)).

  Expect most WFC output to be thrown away by the gate.
- **BSP and cellular automata.** BSP is useful only to cut a large map into regions that each host one set piece. Cellular automata (Johnson, Yannakakis & Togelius, "Cellular Automata for Real-time Generation of Infinite Cave Levels", PCG Workshop 2010) could carve organic silhouettes, such as jungle caves, ice caverns and the hulls of picture levels. The generator would then place ladders and puzzles inside. Neither should drive the gameplay.

## 3. The recommended pipeline, and the order to build it in

**Pipeline per candidate:** plan, build, cheap checks, design gate, score, pick.

1. **Plan:**
   - Pick an archetype and a flow, weighted away from the last few levels.
   - Pick a size and an element mix.
   - Pick warden roles and a difficulty target, given as a bot win-rate band from `curve.ts`.
2. **Build:**
   - The archetype generator lays the skeleton: floors, the start region, the exit region and the routes.
   - Set pieces from the mined library fill the slots.
   - The mission graph places any devices.
   - Wardens go where their role says.
3. **Cheap checks (under 1 ms):**
   - The level parses.
   - Pools are walled.
   - Every ladder can be climbed.
   - No warden starts within 12 cells of the start.
   - The runner can move from the start.
4. **Design gate (median 22 ms):**
   - `solve` passes.
   - Each declared need is proved by ablation.
   - The bot wins without wardens.
   - The bot wins at least once in 10 runs with wardens; stop at the first win.
5. **Score:**
   - Does the win rate land in the target band? (Run up to 6–10 seeds, only on the finalists.)
   - Gold spread and route length.
   - Puzzle structure: dig gold and one-way pairs, with trap cells capped low.
   - A small bonus for symmetry or a clear silhouette.
   - **Novelty**: distance from the last 20 levels on archetype, start and exit regions, warden-role mix and a coarse silhouette. Measure the generator's overall spread with expressive-range plots (Smith & Whitehead, "Analyzing the Expressive Range of a Level Generator", PCG Workshop 2010) as a developer report.
6. **Pick** the best candidate inside the time budget. Never return a level that failed step 4.

**Build order** (each step can ship on its own):

1. **The gate as a library.** Move the checks out of `test/designed.test.ts` into `src/core/gate.ts`, and have the test import it. Run the gate over today's generator and record a baseline: 34% fail on the bot with wardens. *Small; unlocks everything else.*
2. **Quick fixes to the current generator:**
   - Add the bot-with-wardens check to `generate()`.
   - Place the start, the exit and the wardens by role, not by row. Wardens no longer sort to the top.
   - Show the seed in Quick Play, and add a **Save** button that writes to My Levels. *Small, and visible to the player.*
3. **Worker, prefetch and budget** (section 4), plus the options screen (section 5).
4. **The first six archetype generators**, each with an auto-written brief: descent, climb, round trip, escape ladder, rope field, mirror. Then gold race, staircase, out of reach, and the elemental ones (crumble bridges, basins, lava river, fan tower).
5. **The mined set-piece library**, plus a macro layout for large maps (a Spelunky-style path of chunks, with a BSP split for the biggest).
6. **Device missions**: levers, plates, switches, phase blocks and hidden ladders, as small lock-and-key graphs.
7. **The offline batch and MAP-Elites archive**, with a contact-sheet review in developer mode, leading to the "Beyond" packs (section 6).

## 4. Browser speed

Measured on this Mac with Node 26, which uses the same V8 engine as Chrome, using read-only scripts in the scratchpad. The sample was 42 designed levels, every ninth one across all four worlds (`measure/designed.mts`). Times are per level, in milliseconds.

| Check | Median | p90 | Max |
|---|---|---|---|
| `buildGraph` | 0.1 | 0.2 | 0.9 |
| `solve` | 0.2 | 0.4 | 1.0 |
| `puzzleStats` | 0.2 | 0.3 | 0.6 |
| Ablation, all declared needs | 0.1 | 0.3 | 0.4 |
| Bot, no wardens | 4.8 | 10.6 | 12.6 |
| Bot with wardens, one run | 11 | 31 | 68 (worst single run 198) |
| **Full gate (stop at the first warden win)** | **22** | **171** | **287** |
| Win-rate estimate (10 warden runs) | ~110 | ~300 | ~700 |
| Today's `generate()` | 9 | 13 | 18 |

**Bigger maps** (`measure/scale.mts`), on open maps with floors every 4 rows and a ladder every 7 columns:

| Map size | Gold | `solve` | `puzzleStats` | Bot, no wardens |
|---|---|---|---|---|
| 28 × 16 | 12 | 0.2 ms | 0.2 ms | 3 ms |
| 56 × 32 | 48 | 1.4 ms | 1.0 ms | 35 ms |
| 112 × 64 | 192 | 11.5 ms | 7.7 ms | 435 ms (199 s of game time) |

The solver stays cheap at any size we are likely to use. The bot is the cost, and it grows with the map's area times the playing time. Also, the bot's `maxTime` (240–300 s) **must scale with map size**: a 112 × 64 level took 199 game seconds just to collect its gold.

**Keeping Generate instant:**
- **A Web Worker pool.** `src/core` has no DOM access, so the generator, solver, bot and sim run unchanged in a worker. Use `hardwareConcurrency - 1` workers, capped at 4. Each worker evaluates candidates in parallel.
- **Cheap checks first.** The structural checks, the solver and ablation kill most bad candidates in under a millisecond. Only finalists get bot runs, and the 10-seed win-rate run is for the winner only.
- **A budget.** Give 28 × 16 about 300–800 ms (roughly 8–20 candidates), and large maps 2–4 s with a progress bar. When time runs out, return the best level that passed the gate. If none passed, keep trying and show "still looking…" rather than lowering the bar.
- **Generate ahead.** As soon as the options screen opens, and again while a level is being played, keep one or two finished levels per option set ready in a queue. Generate then takes zero time in practice.
- **A cache.** Memoise by (generator version, options, seed) in memory or IndexedDB. Back, retry and opening a shared code are then instant.
- On phones, expect V8 to be 2–4× slower. The worker, the budget and generating ahead cover that.

## 5. The player's flow and the options screen

**Menu.** Quick Play becomes **Generate**, with two choices: **Endless**, which is today's run that gets harder as you go, and **Make a level**.

**Options** (every row has "Any", which is the default):
- **Size**: Classic 28 × 16, Large 56 × 32, Huge, or Any.
- **Element**: Jungle, Temple, Foundry or Frost, plus "mix in a second element" (today `features()` borrows a second hazard when difficulty is over 0.5).
- **Ingredients** (toggles): digging puzzles, ropes and vines, the element's hazards, devices (levers, plates, switches, phase blocks), hidden ladders, bombs and power-ups.
- **Wardens**: none, few or many; which kinds (hunter M, patrol B, wanderer V); or Any.
- **Difficulty**: Easy, Normal, Hard or Brutal. Each maps to a target bot win rate taken from the curve bands, for example Easy ≥ 0.85, Normal 0.55–0.85, Hard 0.25–0.55, Brutal 0.1–0.3.
- **Style**: any archetype, or pick one (Descent, Climb, Round trip, Escape ladder, Mirror…).
- **Seed**: blank means random.

**What "Any" means.** Draw each unset option from a distribution weighted by the player's progress. Only offer elements and devices the player has met: an unlocked world, or ingredients taught in Training. Avoid the archetypes of the last few generated levels. The level then shows what was chosen.

**Preview card.** A minimap thumbnail, the generated brief's one-line idea ("A descent: every drop is one way"), the size, the warden count and the measured difficulty. Buttons: **Play**, **Reroll**, **Save**, **Copy code**.

**After a generated level** (win or quit): **Save this level**, **Next**, **Retry**, and an optional "liked / not for me" that is kept locally. Later this can weight the generator toward what the player likes.

**Saving.** Use the existing My Levels list (`lre.custom.v1` in `store.ts`, through `upsertCustom`). Add optional fields to `CustomLevel`: `source: 'generated'`, `seed`, `generatorVersion`, `options`, `brief`, and the player's best result.
- Save the **full `LevelJSON`**, not just the seed. A seed only reproduces a level on the same generator version.
- My Levels shows a "generated" badge and filter, and Edit opens the level in the editor. "Generate, then touch it up" is a feature in its own right.
- Size: a 28 × 16 level is about 1–2 KB and 112 × 64 about 10 KB, so localStorage holds hundreds. Move to IndexedDB if lists get long.

**Sharing:**
- **Short code**, for example `LR3-JL-M2-H-7f3k9q`: the generator version, the options and the seed. It is exact only on the same generator version. Pin each version with a few golden-seed tests, so any change to output is a deliberate version bump.
- **Long code or file.** The existing editor export and import, compressed, always works on any version. On import, a short code from an older version falls back to "ask your friend for the long code".
- Quick Play's seed comes from `Date.now()` today and is never shown. Shown seeds also allow a "daily level" later, the same seed for everyone, in the manner of Spelunky's daily challenge.

## 6. Carrying on past the hand-made levels

Today `campaignLevel()` falls back to `generate()` for any world slot without a designed level. The Foundry slots after chapter 6 are an example. That breaks the doc's rule that "the campaign never regenerates a level at runtime", and it brings the problems in section 1 back into the campaign.

Proposal:
- **"Beyond" chapters per world.** After a world's last hand-made chapter, offer extra chapters of generated levels in that world's element, following the doc's chapter pattern: introduce, practise, combine, twist, breather, harder, harder, trick, test, finale. Use the curve's steep bands with the per-world shift.
- **The same bar.** Every level passes the full gate:
  - it is solvable, and each need is proved by ablation;
  - no warden starts within 12 cells, pools are walled, and ladders can be climbed;
  - the bot wins without wardens, and at least once in 10 with wardens;
  - neighbours differ in archetype and in shape;
  - the chapter's average lands in its band.

  Add the new macro-structure novelty check to the neighbour rule. Solid likeness alone missed the old generator's sameness.
- **Made offline, shipped as data.** An overnight Node batch fills a MAP-Elites archive per world (archetype × difficulty band × size). Picks are reviewed on the developer contact sheet, then frozen into `src/levels/<theme>/beyondNN.ts` with their auto-written briefs, marked as generated. The levels are then fixed, testable, reviewable and the same for every player.
- **Endless after Beyond.** If the player wants more still, endless Generate in that world's element, with the options locked to the world.

## 7. Risks and open questions

**Risks:**
- **The bot is the quality proxy, and it has known blind spots.** It doesn't plan to use wardens as tools, it can spend cracked floors in the wrong order, it treats hidden ladders as already there, and it is weak on breath and on narrow patrol corridors (see the map notes). At first, keep generated levels to what the solver and bot model well. Leave warden-plug and warden-helper archetypes to hand design, or generate a `route` with them.
- **The solver's simplifications.** It fires each trigger once, counts cracked floor as floor, and ignores side wind. Generators must stay inside the modelled mechanics, or rely on the bot for proof.
- **"Good" is partly taste.** The gate proves a level is fair and needs its trick. It can't prove the level is pleasing. The score and the review loop (contact sheet, liked flags) are what lift the levels from valid to good. Budget review time for every Beyond pack.
- **Determinism across versions.** Seeds break when the generator changes. Pin versions with golden tests, and save full level data.
- **Large maps.** Bot runs grow with area times game time. `maxTime` must scale, and big maps need the progress bar and generating ahead. Warden counts and difficulty bands haven't been calibrated for big maps yet.
- **Shared code with iso.** `placeItems` and `features()` are shared with the iso generator. Changes for the side view must not regress iso, or the side-view logic should split off.

**Questions for the owner** (my recommendation first):
1. Should Beyond chapters be **fixed packs reviewed offline** (recommended: same bar, same levels for everyone) or generated live per slot?
2. Should generated levels **count toward unlocks and progress**? I recommend no for Generate, yes for Beyond packs.
3. Should Generate **only offer elements the player has unlocked**? I recommend yes, with everything open in developer mode.
4. Is a **version-locked short code** acceptable for sharing, with the long code as fallback? I recommend yes.
5. Should **warden-plug and warden-helper** levels ever be generated? I recommend not in the first version.
6. Should we **replace** the room-grid generator, or keep it as one archetype ("puzzle rooms") among many? I recommend keeping it as one archetype once it passes the gate, with start and exit placed by role.
