# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

`@spriteworld/battle` is a from-scratch, **JavaScript-only** Pokémon battle engine. It follows PokeRogue's architecture (phase queue, MoveAttr/AbAttr, battler/arena tags) and implements mainline rules per generation (Gens 1–3 in full; later rules as battle features), with optional PokeRogue extras (passives, boss HP segments, critical captures). It has two layers:

- `src/engine/`: a headless, deterministic, synchronous battle engine. It takes commands and emits an event log.
- `src/scenes/`: a Phaser 3 `BattleScene` that replays engine events with animations and collects player input.

The character project (`../character`) runs its battles on it (`../character/src/battle/`, its docs/BattleWiring.md). The full roadmap is in `docs/ImplementationPlan.md`.

## Hard rules

- **No TypeScript.** Plain ES modules plus JSDoc only.
- **Pokémon data lives in `../data` (`@spriteworld/data`).** That covers species, moves, move/ability attrs, items, type charts and per-gen formulas. This repo holds runtime state and orchestration only.
- **Every calculation takes a `generation` param** (data's `GEN_N` config object, default `GEN_3`). Always pass it explicitly from the engine.
- **`src/engine/` never imports `phaser`.** `src/engine/noPhaser.test.js` enforces this.
- **No `Math.random` in the engine.** Use the injected `BattleRng` streams, so the same seed and commands always give the same event log.
- **data/ changes need not be backward-compatible, but character/ must keep working.** After changing data/, run character's `npm test`, plus `npm run build` (with battle npm-linked it builds cleanly; it must stay that way). The data/ refactor roadmap is in `../data/docs/RefactorPlan.md`, and how its phases map onto the milestones is in `docs/ImplementationPlan.md`.
- **Read move data via `getMoveDef(id, generation)` only.** Move fields live in data's `moves/moveTable.js` (a row per move, latest-gen values) and `moves/genOverrides.js` (what differs in each earlier generation).
- Major architectural changes ship with doc updates in `docs/`.

## Commands

```bash
npm run dev       # Dev harness at http://localhost:8087
npm run build     # Browser build of the harness → dist/ (Phaser bundled, assets copied, relative base)
npm run preview   # Serve dist/ at http://localhost:8088
npm run build:lib # Vite lib mode → dist-lib/{index,engine,scenes}.js (ES; phaser + @spriteworld/data external)
npx jest          # Run tests
npm run test:e2e  # Playwright browser tests (e2e/), Vite on port 8089; E2E_PREVIEW=1 tests the dist/ build
npm run docs:gen  # Regenerate docs/gen1..3/{moves,abilities}.md and docs/gen4|5/abilities.md from data
npm run docs:check # Fail if those pages are stale or a move / ability row is invalid (docs/Testing.md)
```

## Layout

| Path | Purpose |
|---|---|
| `src/engine/core/` | Phase, PhaseQueue (PokeRogue phase-tree semantics), EventLog, BattleRng, BattleError, BattleContext (data's ctx port: every state change goes through it and emits its event; battler tags, weather, side and slot conditions live here), eventPositions, turnControl (moves that change the turn: After You, Quash, Round, Instruct, Ally Switch). Turn order is fixed in TurnStartPhase; a MovePhaseQueue is added only when a gen needs dynamic order |
| `src/engine/field/` | Battler (runtime Pokémon; tags in `summon.tags`), BattlerView, MoveSlot, BattleSide (player trainers are config objects on it), BattleField (battlerIndex 0 P0, 1 E0, 2 P1, 3 E1, and so on: slot × 2 + side), bossSegments, raid, passives |
| `src/engine/phases/` | One file per phase (Encounter … BattleEnd) |
| `src/engine/{moves,abilities,items,ai,text}/` | Targeting/damage/restrictions/Substitute glue, ability dispatch, held and bag items, enemy AI, message templates. EXP is `phases/ExpPhase.js` |
| `src/engine/testing/` | BattleHarness (GameManager-style API), fuzz, TEST_RULESET, golden battle tests, `genDocs/` (builds and checks docs/gen*/) |
| `src/scenes/` | BattleScene, EvolutionScene (+ pure helpers in `evolution/`); `battle/` (layout, viewState, eventSteps, commandFlow, labels, assets, widgets), `ui/` (themes, Window, Menu, MessageBox, text, screen, cursor), `party/` (the party screen shared with character: PartyScreen, SummaryScreen, MonCard, MonDetailPane, monView; docs/SharedPartyUI.md), `input/`, `audio/` (volume, cries, looping music from a point). See docs/Scene.md and docs/UI.md. `assets/envBase.js` is the only file reading `import.meta.env` (Jest maps it to `__mocks__/envBase.js`) |
| `src/scenes/testing/` | `fakeScene.testUtil.js`: fake Phaser scene systems (manual clock, keyboard, loader, sound) for widget and BattleScene tests; see docs/Testing.md |
| `src/dev/` | Dev harness: `main.js` (Phaser page, index.html), `harness/` (battle test harness page, harness.html), `gallery/` (UI gallery, gallery.html: the party UI from fixture Pokémon, plus the row-alignment measure) and `showdown/` (Showdown replay page, showdown/index.html: fetches `<replay>.log` and plays it through BattleScene); see docs/TestHarness.md |
| `e2e/` | Playwright browser tests (`playwright.config.js`); the `errors` fixture fails a test on any page error |
| `public/` | Symlinks to the battle asset folders in `worlds/_base` (battlescene, pokemon, ui, font, items, characters, se → soundfx, bgm, cries), at the paths character serves them. The build copies them into `dist/`; `scenes/battle/publicAssets.test.js` checks every file the scene loads is there |
| `worlds/_base` | Git submodule: [Spriteworld/world-base](https://github.com/Spriteworld/world-base), the shared world assets character uses too. `git submodule update --init` after cloning |
| `scripts/import-move-anims.mjs` | Imports PokeRogue's move animations into world-base (docs/Scene.md#move-animations) |
| `docs/` | Architecture, Integration, Scene, UI, SharedPartyUI, AI, BattleTypes, BattleFeatures, Events, PortingReference, Generations, Testing, TestHarness, ImplementationPlan; `gen1`–`gen3/` hold the generated per-gen `moves.md` and `abilities.md`, `gen4/` and `gen5/` the generated `abilities.md` (`npm run docs:gen`) |

### Path aliases (vite.config.js, jest.config.cjs, jsconfig.json)

| Alias | Path |
|---|---|
| `@` | `src/` |
| `@Engine` | `src/engine/` |
| `@Phases` | `src/engine/phases/` |
| `@Scenes` | `src/scenes/` |
| `@UI` | `src/scenes/ui/` |

## Conventions

- ES modules with explicit `.js` extensions, semicolons, 2-space indent, single quotes, trailing commas.
- Classes for stateful things (default export, PascalCase file name); named function exports for helpers (camelCase file name).
- Engine event types are `namespace:kebab-name` (`move:pp-change`), all lowercase; see docs/Events.md.
- JSDoc on public functions; `// ─── Section ───` banners; underscore prefix for private fields.
- Tests sit next to the code as `*.test.js`, using `describe('Class.method')` and `test('does X when Y')`.
- Phaser is a **peerDependency**. The consumer must set `resolve.dedupe: ['phaser']` (see docs/Integration.md).

## Adding battle content

1. **Move:** in data/, set its fields (target, flags, priority, critStage) in its `moves/moveTable.js` row, with per-gen differences in `moves/genOverrides.js` (regenerate with `scripts/gen-moves.mjs`), and map its pokeemerald `effect` to an attr list in data's effect-keyed registry (`moves/attrs/effectAttrs.js`; `getMoveDef` attaches it as `def.attrs`, `null` = not mapped yet). Add attr unit tests against `FakeBattleContext`. Make sure the coverage test passes.
2. **Ability:** in data/, register its AbAttrs and use the hook names listed in data/docs/BattleRules.md. Add unit tests.
3. **Held item:** in data/, give the item `HeldItemAttr` effects and add unit tests.
4. **Engine-side tag or phase:** a battler tag is a data `VOLATILE` key handled through `BattleContext.addTag` / `removeTag` (end-of-turn work in `EndTurnPhase`); a phase goes in `src/engine/phases`. Add a harness test. If it changes the event stream, update the goldens deliberately.

## Local dependency

`@spriteworld/data` is the sibling `../data` package (consumed from source; ignore its stale `dist/`). Run its tests with `npm test` (or `npx jest`).
