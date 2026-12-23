# Iso adventure: plan

The iso game becomes its own adventure: an overworld you walk, vaults behind doors, keys and relics that open new ways, and a short story. It has no tie to 2D progress. This plan builds on the outline in `docs/level-design.md` ("Story", "Overworld", "Vault design").

## Decisions (2026-11-17)

- **The adventure replaces the old iso track** (30 generated iso levels per world). Iso training stays as its tutorial, and Quick Play can still generate iso levels.
- **Story by short illustrated cards:** a few lines over pixel art at the opening, on entering each realm, on winning each core, and at the ending. Vaults stay wordless.
- **Vertical slice first:** the Earth realm playable end to end. Then play it, adjust, and fill out all four realms (200 vaults).
- **Relics do both, lightly.** Each relic opens overworld paths and gives one small perk inside vaults. Every vault can still be beaten without relics from later realms.

## What already exists

- Iso levels on the game's iso rules: walkways, four directions, corner drops, ladders on wall faces, digging, triggers, bombs (`src/core/isoBuild.ts`).
- A rotating iso view with zoom (`src/render/isoView.ts`).
- The sim, solver and bot all work in 3D, so iso levels can be proved and measured.
- Iso training levels (`src/game/tutorials.ts`) and an iso generator.
- `LevelJSON` stores iso maps as layers of row strings. Play contexts are `campaign`, `quick`, `custom` and `test`. Progress lives in `src/game/store.ts`.

## What to build

1. **Designed iso vaults.**
   - A text format for designed iso levels: layers of rows plus a brief, alongside `Designed`.
   - An iso version of the design gate:
     - the level is solvable, and each need is proved by ablation;
     - the bot wins without wardens, and at least once in 10 runs with wardens;
     - no warden starts near the start;
     - every ladder can be climbed.
   - A difficulty measure per realm.
   - Each vault also carries metadata: id, realm, kind (main, side, key, core), reward (a key or a relic), and what it requires.
2. **The overworld.** One large walkable iso map per realm.
   - It uses the same movement rules as vaults, has no wardens and no gold, and the camera follows you.
   - **Markers** on the map:
     - **vault doors** (a cell, linked to a vault id);
     - **key gates** (a gate id and the key that opens it);
     - **relic gates:**
       - Pickaxe: cracked walls you can dig;
       - Diving helm: deep water you can cross;
       - Heat ward: cooled lava paths;
       - Wind cloak: updrafts that lift you to sky islands;
     - **story triggers**;
     - **the spawn point**, and **links to the neighbouring realms**.
   - Gates are applied when the map loads, from the keys and relics you hold. An opened gate stays open.
3. **Scenes.**
   - An overworld scene, with a HUD for keys, relics and vaults cleared.
   - A `vault` play context: it starts at a door, and winning or quitting returns you to that door. A cleared door shows a mark, and you can replay it.
   - A story-card scene.
   - A realm map screen, using the minimap.
   - The title screen gets **Adventure**, and the world select drops the iso track.
4. **Saving.** `lre.adventure.v1` holds the realm and position, the vaults cleared, the keys, the relics and the story cards seen. Continue resumes where you stood.
5. **Relic perks inside vaults.** These are candidates, to tune in play:
   - Pickaxe: faster digging.
   - Diving helm: longer breath.
   - Heat ward: survive one touch of fire per vault.
   - Wind cloak: side gusts push you less.
6. **Progression checks** (tests), so a realm can't trap you:
   - Simulate a player who clears the main path in order and picks up each key and relic. Every main vault must be reachable, every side vault reachable once its key or relic is held, and the core reachable at the end.
   - You can always walk back to earlier areas and realms.
   - No key is used up in a way that strands you.
   - Every door links to a vault that exists and passes the gate.
7. **Art.** New pixel sprites in the existing iso style:
   - vault doors, open and cleared;
   - key gates and relic gates;
   - the four relic icons;
   - overworld paths and decoration;
   - backdrops for the story cards.

## The Earth vertical slice

- **The overworld:** a Jungle realm of about 40 × 40 cells across a few height levels. It has a main path, a branch behind a key gate, and a cracked wall that only the Pickaxe opens (to show backtracking).
- **About 10 vaults:**
  - 6 on the main path;
  - 1 key vault;
  - 2 side vaults behind the key gate;
  - the core vault, which gives the Pickaxe.
- **Story cards:** the opening, entering Earth, and winning Earth's core.
- **Done when** it can be played start to finish in the browser, the progression checks pass, every vault passes the iso gate, and saving and Continue work. Then we play it together and adjust before building the rest.

## Order of work

1. The iso designed-vault format and the iso gate, plus a few test vaults.
2. The overworld data model and scene, with walking, the camera and doors that enter vaults and return.
3. Keys, gates, relics and saving, plus the progression checks.
4. Story cards, the HUD, the realm map, and the title screen's Adventure entry.
5. Earth slice content: the overworld map and 10 vaults (agents can design vaults in parallel once step 1 lands).
6. Playtest with you, then adjust.
7. All realms: four overworlds and 50 vaults each (30 main, 15 side, 4 key, 1 core), with the story beats. Retire the old iso track.

## The engine (steps 2–4, built)

- **Overworlds** are in `src/adventure/overworld.ts` (the types, `applyGates`, and `OverworldBuilder` for laying a realm out by hand). The realms are in `src/adventure/realms.ts`. Earth's overworld is the Jungle Ruins (40 × 40, four heights). It has:
  - a clearing to start in;
  - the old road east past the first vault and over the river gorge;
  - the east bank and a cliff up to a ruined plaza;
  - the high bridge back west to the foot of the mountain, where the key vault sits beside the barred gate (`earth-1`);
  - the sanctum (`earth-side-1`) and the summit (`earth-core`) up the mountain beyond the gate;
  - a cracked wall just south of the clearing, which the Pickaxe opens to reach `earth-side-2`.

  The Sky Garden is a small demo of every relic gate, not linked from Earth, for tests and developers. Walkways are stone, so nothing on the overworld can be dug.
- **Gates.** A key gate is a block in the walkway that names its key, such as `earth-1`, the reward of a key vault. Opening it uses up that key, and it stays open. The relic gates are:
  - a cracked wall (Pickaxe);
  - deep water (Diving helm);
  - lava that cools to stone (Heat ward);
  - a dead vent that becomes an updraft (Wind cloak).
  
  Relic gates are open while you hold the relic.
- **Vaults** are listed in `src/adventure/vaults.ts`, which reads the designed iso vaults from `src/levels/iso/` and starts each one at `vaultDifficulty` for its place in the realm. Until the rest of Earth is designed, iso training levels and generated iso mazes stand in for `earth-main-2..6`, `earth-side-1` and `earth-side-2`. A design with the same id replaces its stand-in automatically.
- **Saving.** `src/adventure/save.ts` keeps `lre.adventure.v1`. A vault's reward is given the first time it's cleared only. Side vaults give a bonus treasure. The overworld HUD and the realm map count vaults cleared and treasures found, out of the realm's totals.
- **No lives in the adventure.** Dying in a vault starts it again. There is no game over, and the vault HUD has no lives counter.
- **Relic perks** only apply when the relic is held. They are `Perks` in the sim, and every perk is optional. The values below are first guesses, to tune in play:
  - Pickaxe: digging keeps you busy for 0.6× as long;
  - Diving helm: 8 s of breath instead of 5;
  - Heat ward: one touch of fire per vault, which throws you back if you stepped into it and shields you for 1.5 s;
  - Wind cloak: side winds push you half as hard.
- **Scenes** are in `src/scenes/adventure.ts`: the New / Continue menu, the overworld, story cards and the realm map. Vaults play in the play scene's `vault` context.
  - On the overworld, Use (Space or C) enters a door or opens a gate, O shows the realm map, and V zooms. The arrows walk, and the [ and ] keys turn the view.
- **Progression checks.** `test/progression.ts` (`checkProgression`) is the helper realm content should run in its tests. `test/adventure.test.ts` shows how.

## Open questions, for later

- The overworld's look: one continuous map per realm, or a few linked screens?
- How hard side vaults should be compared with the main path (the plan says "optional and can be harder").
- Whether cleared vaults keep a best time or score.
- Whether the ending unlocks anything, such as a 2D bonus chapter.
