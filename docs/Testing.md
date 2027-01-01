# Testing

- `npx jest` runs everything. Tests sit next to the code as `*.test.js`.
- `src/engine/noPhaser.test.js` keeps the engine renderer-free.
- `npm run test:e2e` runs the Playwright browser tests in `e2e/`; `npm run test:all` runs both.
  `E2E_BASE_URL=http://<host>:8089/` points them at a Vite server that is already running (`npx vite --port 8089`
  on the server) and starts none, so another machine can run the browsers, e.g. Windows over a network share, whose
  `node_modules` has Linux-only esbuild / Rollup binaries and can't start Vite itself.
- Jest maps `phaser` to `__mocks__/phaser.js`: a `Scene` with a `DataManager` registry (`get`/`set`, emitting
  `setdata-<key>` then `changedata-<key>` on its `events`) and stateful `GameObjects` (GameObject, Container, Image,
  Sprite, TileSprite, NineSlice, Text, Graphics recording its draw `commands`, Rectangle, Zone, ParticleEmitter) that keep position, scale, alpha, tint,
  depth, visibility and texture. Like Phaser's, every GameObject has a `name` field and `setName`, so a subclass
  defining a getter-only `name` throws in Jest as it does in the browser. Modules that subclass Phaser classes import, and the scenes run, under Node.
- `npx jest --coverage --coverageReporters=html` writes a browsable report to `coverage/index.html` (git-ignored).
  Test helpers (`*.testUtil.js`) are left out of the report (`coveragePathIgnorePatterns` in `jest.config.cjs`).
  The two entry files (`src/index.js`, `src/scenes/index.js`) only re-export, so they have no statements and show 0%;
  `src/index.test.js` checks every name they export is defined.

## Scene tests (`src/scenes/testing/fakeScene.testUtil.js`)

Widgets and `BattleScene` run under Jest against fake scene systems, with no browser:

- `attachFakeSystems(scene, { textures, audio, json, width, height, clock })` gives a mock `Scene` an `add` factory, a
  manual `time` / `tweens` clock, `load`, `cache`, `textures`, `sound`, `scale`, `cameras` and keyboard `input`. It
  returns `{ scene, clock, press(code), loaded, played, tracks, displayList, camera }`. `textures` / `audio` are
  predicates for which keys exist (default: all of them); `json` is the JSON cache by key (default: empty).
- `fakeScene(fake)` makes a bare scene with those systems, for testing a widget on its own. `textsIn(container)` lists
  the text in a container, depth-first.
- `clock.run({ until, ms, maxSteps })` advances to the next timer or tween end, again and again, until `until()` holds
  (or nothing is scheduled), and returns whether it was met. A tween ends at
  `delay + duration × (repeat + 1) × (yoyo ? 2 : 1)`; endless tweens (`repeat: -1`) never schedule.
- `press('KeyZ')` fires a keydown: Z / Enter / Space confirm, X / Escape / Backspace cancel, arrows and WASD move, R is the
  pad's R.
- `add.zone`, `add.particles` and `make.graphics(config, addToScene)` are there for the field indicators. The Phaser
  mock (`__mocks__/phaser.js`) records `Graphics` draw commands (`commands`, including `fillEllipse` / `fillPoints`)
  and `generateTexture` calls, has `Zone`, a `ParticleEmitter` that keeps its `config` and `emitting` flag,
  `setInteractive` (`obj.input.enabled`) and `setDisplaySize`. Hover is tested by emitting the event on the object:
  `zone.emit('pointerover')`, and clicks the same way: `zone.emit('pointerdown', { button: 0 })` (`button: 2` is a
  right click). Scene-wide clicks (MessageBox, the target screen) go through `scene.input.emit('pointerdown', pointer)`
  with `worldX` / `worldY`. The mock's EventEmitter has `listenerCount(event)`, for checking a widget unhooks its
  listeners. Mock text is 6 px a character before its 1/6 scale, so 1 logical px a character. The fake texture
  manager says every key exists and has no `createCanvas`, so `outlinedTexture` returns its outlined key without
  making it; a test that wants it made overrides `exists` and adds `createCanvas`.

`BattleScene.test.js` launches the real scene (`launch({ preset, ...data })` runs `init`, `preload` and `create` with
a battle from a test preset), then plays it with `playOut(h, policy)`, which presses `policy(scene, n)` or, by
default, Z (cycling the arrows past a disabled move). `untilScreen(h, kind)` waits for a CommandFlow screen
(`scene.status.screen`). For screens no preset reaches (learn a move, a PP item, the catch prompt), a `scripted`
driver feeds the scene hand-written event batches and requests, and records the responses. A test fails rather than
hangs: `clock.run` stops when nothing is scheduled, and `playOut` has a press limit.
- Browser tests read `window.__battleGame.scene.getScene('BattleScene').status` and mostly launch with `speed=20` (the ability-bar test uses `speed=2`, so the bar stays
  out long enough to read).
  The battle test harness page and its jsdom/Playwright tests are described in [TestHarness.md](TestHarness.md).

## BattleHarness (`src/engine/testing/BattleHarness.js`)

```js
import BattleHarness, { mon } from '@Engine/testing/BattleHarness.js';
const h = new BattleHarness({
  generation: 3, seed: 1, format: 'single', type: 'wild',
  player: [mon('bulbasaur', 10, ['tackle'])],
  enemy: [mon('pidgey', 5, ['tackle'])],
  enemySide: { name: 'YOUNGSTER' },   // optional side fields
}).start();
h.forceHit(2).forceNoCrit(2).forceRoll(0, 0);
h.fight(0);                 // doubles: h.fight({ moveIndex: 0, target: 3 }, 1)
h.events('damage'); h.messages(); h.player(); h.enemy(1);
h.players(); h.enemies();   // each side's battlers by slot (null = empty slot)
h.switchTo(1); h.run(); h.autoFight(30);
```

Forcing: `forceHit/forceMiss` (label `accuracy`), `forceCrit/forceNoCrit` (`crit`), `forceRoll` (`damageRoll`;
Gen 1/2 217–255, Gen 3 0–15 with 0 = max damage), `forceEscape`, `forceEffect(success, times)` (`effectChance`), `forceParalysis(full)`, `forceConfusion(selfHit)`
(gen-aware), `forceThaw(thaw)`, `forceProtect(success)`, `forceCatch` (`catch`), `forceCriticalCatch` (`criticalCatch`). Anything else: `h.force(label, …values)` or `h.rng.force(label, …values)`.
Each forced value is used once, by the next roll with that label.

The harness's battles use `TEST_RULESET` (`testing/testRuleset.js`), which allows every format in any generation;
pass `ruleset` to test a world's (`ruleset: undefined` gives the generation's default).
Every format works: pass `format: 'double' | 'triple' | 'horde' | 'boss' | 'raid' | 'sextuple'` and give `fight` one move per player slot,
e.g. a horde `h.fight({ moveIndex: 0, target: 7 })`, a raid `h.fight(0, 0, 0, 0)`. Battler indexes have gaps in
unequal layouts (a horde is 0 against 1, 3, 5, 7, 9), so read positions from `players()` / `enemies()` or the
events' `side` / `slot` rather than counting.

## Suites

| Suite | What it checks |
|---|---|
| `core/PhaseQueue.test.js` | phase-tree order: children before siblings, addFirst, addDeferred, clear |
| `core/BattleRng.test.js` | seeding, independent streams, forcing |
| `core/EventLog.test.js` | event type names (`namespace:kebab-name`) and docs/Events.md agree with the engine; `seq` / `turn` numbering, `drain`, `ofType` |
| `field/BattlerView.test.js` | the read-only view data's attrs see: position, live state, per-switch-in and per-turn fields, the Gen 1 Special stage, one cached view per battler |
| `phases/TurnStartPhase.test.js` | Quick Claw: Gen 3's shared turn number against 0xFFFF·20/100, Gen 2's rand(256) < 60 per holder, no roll without a holder |
| `testing/BattleHarness.test.js` | `autoFight` answers replacement and learn-move requests until the battle ends |
| `Battle.test.js` | start, commands, validation (invalid responses change nothing), miss/crit/immunity, Struggle, run, faint/replace, switching, doubles targeting |
| `storedMon.test.js` | the game contract with data's stored Pokémon (`buildStoredMon`, as character keeps them), Gen 1–3: the party passed in is not changed, `result.party` hands back the same records (`pid`, nickname, OT IDs …) with the battle's changes, a result party is a valid spec for the next battle (HP, PP, EXP, level), replay; PP Ups, stored EVs, shininess from personality / DVs, Pokérus doubling EVs, a held berry used up; the bag as a `{ list, remove }` adapter (one `remove` per item used, empty items gone from the request) and as a plain object. character's end of it is `character/src/battle/battle.integration.test.js` |
| `testing/determinism.test.js` | same seed + responses → identical log (Gen 1–3); `Battle.replay`, including a raid where trainers drop out and join back (`setController` in the command log) |
| `raid.test.js` | `player.trainers` (config errors, one trainer for every slot, owners), controllers (1 human + 3 AI, 2 + 2, own bench and bag, dropping out, joining back, replay), raid rules (turn and faint limits, revival, running, the catch) |
| `formats.test.js` | the field layouts: triple (0, 2, 4 v 1, 3, 5), horde (0 v 1, 3, 5, 7, 9; intro, target picks, spread cut), boss (wild and trainer), raid (0, 2, 4, 6 v 1; no running), sextuple (0, 2 … 10 v 1, 3 … 11; eleven targets, Surf hits six) |
| `moves/targeting.test.js` | targeting tables: `choosableTargets` and `resolveTargets` for every `MOVE_TARGET` from a player and an enemy doubles position (no pick, ally picked, foe picked), singles, fainted-pick retargeting |
| `testing/fuzz.test.js` | 200 seeds × (Gen 1/2/3 trainer and wild singles, Gen 3 trainer/wild doubles (one trainer run with half the Pokémon given Lightning Rod, Pressure or a trapping ability), trainer/wild triples, wild hordes, trainer/wild boss, wild raids (also with one trainer per slot, human or AI, flipping controllers mid-battle, under raid rules with a turn and faint limit, revivals and the catch), a trainer double with two trainers, trainer/wild 6v6), and 100 seeds of every other format × battle type × Gen 1–3 the default ruleset types allow (Gen 1/2 doubles, triples, hordes, bosses, raids and 6v6; a test checks the matrix is complete), movesets drawn from every move of the gen: HP in bounds, stages in ±6, PP ≥ 0, no fainted active battler, battle ends (or is a stalemate: no HP change in 50 turns), nothing after `battle:end`, contiguous `seq` |
| `testing/fuzz.test.js` "smart vs smart" | 20 seeds × every format × battle type × Gen 1–3 with both sides played by the `smart` AI (player slots as AI trainers) and the enemy trainer carrying 0–4 random usable items (`playRandom(…, { ai: true })`): the same invariants |
| `testing/fuzz.test.js` passives | PokeRogue passives on (`playRandom(…, { passives: true })`: every Pokémon gets a random Gen 3 ability as its passive, drawn from its own rng stream so the other seeds' battles are unchanged): Gen 3 trainer single and double, wild triple and raid, and smart vs smart in single, double and 6v6 trainer battles. The same invariants |
| `abilities/abilities.test.js` | the ability hooks in battle: switch-in abilities, move blocks, contact and status abilities, sleep blockers, end-of-turn abilities, none in Gen 2, contact abilities on a fainting holder, damage modifiers |
| `abilities/passives.test.js` | who has a passive (spec, table, later-gen / same-as-ability / Gen 2 none, bosses with the extra off), `switch:in` and `ability:show` fields, Levitate / Huge Power / Limber passives, Skill Swap, Transform, Trace + Intimidate |
| `ai/*.test.js` | presets and flags, move scoring and picks, targets, switching (matchups, dampener, `boss`, replacements), trainer items (rules, text, keep rule, doubles, Gen 1/2) |
| `testing/golden/*.test.js` | event-log snapshots of scripted battles (`wildSingle`: Gen 1/3 wild, Gen 3 wild catch; `genQuirks`: Gen 1/2 trainer singles through the M4e quirks; `abilities`: a Gen 3 trainer single through the ability hooks; `wildBoss`: a Gen 3 boss-format battle against a 3-bar, 2-action boss; `wildHorde`: a Gen 3 horde under a world ruleset that allows it, Surf down to one foe, then a catch; `trainerTriple`: a Gen 3 trainer triple through edge and centre reach; `trainerLevelUp`: a Gen 3 trainer single through level-up, prize money and Pickup; `trainerDouble`: a Gen 3 trainer double through Helping Hand, Follow Me, Lightning Rod, Magnitude on all others and a two-slot replacement; `raid`: a Gen 3 raid of one human and three AI trainers against a 2-bar Snorlax, with a revival, a win and an AI trainer's catch; `trainerItems`: a Gen 3 gym leader using X Defend on turn 1 and a Super Potion on its last Pokémon). **Update snapshots only on purpose** (`npx jest -u <file>`) and check the diff |
| `phases/EveryMove.test.js` | one battle test per Gen 1–3 move (ids 1–354) in Gen 3 rules (see below) |
| `phases/GenDifferences.test.js` | one battle per move behaviour that changes between generations, for each generation in data's `GEN_DIFFERENCES` registry (see below) |
| `phases/ModernMoves.test.js` | Gen 4–8 moves (ids 355+) in the generation each came in: field and side conditions, hazards, protection, turn order and called moves, switching, two-turn moves, moves for everyone on the field, blocks, damage, how the AI rates them |
| `phases/Gen9Moves.test.js` | the Gen 9 and Legends: Arceus moves (ids 827+): types taken from the user, guards, Salt Cure and Syrup Bomb, Shed Tail, Revival Blessing, moves that can't be used twice running |
| `phases/Weather.test.js` | the later weathers: the battle-start weather line, fog and snow at the end of the turn, Safety Goggles, weather rocks, volcanic ash and the map's strong winds, the primal weathers (moves blocked or fizzling, Air Lock, strong winds, ending on switch-out or faint, one replacing another), Gen 9 snow from Snowscape |
| `phases/MoveEffects.test.js` | Reflect/Safeguard/Spikes and Rapid Spin, Ingrain, Curse, Yawn, Perish Song, Destiny Bond, Lock-On, Hi Jump Kick crash, Pay Day money, infatuation |
| `phases/{CalledMoves,CopyMoves,DelayedMoves,InterceptMoves,ItemMoves,MoveRestrictions,ReactiveMoves,Substitute,SwitchMoves,Trapping,Gen1Binding}.test.js` | moves by family: Metronome and Sleep Talk, Mimic / Sketch / Transform, Future Sight / Wish, Follow Me / Magic Coat / Snatch / Lightning Rod, Thief / Knock Off / Trick, Disable / Encore / Taunt, Counter / Bide / Focus Punch, Substitute, Roar / Baton Pass / Pursuit, trapping and running, Gen 1's Wrap |
| `phases/{ExpPhase,CapturePhase,BattleEndPhase,ResidualPhase,ShiftOfferPhase,TerastallizePhase}.test.js`, `core/Terastallize.test.js` | EXP, level-ups and the learn-move request; catching; prize money, badges, Pickup and Pokérus after the battle; end-of-turn damage; the switch offered when a trainer sends out the next Pokémon; Terastallization |
| `phases/{SafariPhase,WildFleePhase,ghost}.test.js` | Safari Zone battles, roaming Pokémon that flee, the unidentified ghost |
| `items/*.test.js` | bag items (medicine, PP, battle items) and held items, by generation |
| `config.test.js`, `features.test.js` | the battle config's checks; the battle features, per generation and switched on or off |
| `field/*.test.js`, `core/eventPositions.test.js` | battler indexes and field order, stats, the view, boss segments, who fainted to what (`BattleResult.faints`), trainers' mid-battle lines, events' `side` / `slot` |
| `swapMoves.test.js`, `triples.test.js`, `ScriptedBattle.test.js` | reordering moves while choosing commands; triple targeting, Shift and auto-centring; the scripted driver for made-up battles |
| `dev/showdown/showdownLog.test.js` | the Showdown replay page's log reader |
| `dev/harness/*.test.js` | harness Showdown team text, session (steps, undo, replays) and the page under jsdom (see TestHarness.md) |
| `dev/gallery/*.test.js` | the UI gallery's fixture teams (levels, shiny, statuses, Pokérus, PP) and the row grouping behind the alignment check (overlap, windows, tolerance) |
| `scenes/**/*.test.js` | the scene's pure modules: themes, screen fit, cursor maths, input key maps, volume, layouts for every format, viewState over recorded battles, eventSteps (every Events.md event has a step), CommandFlow (valid responses for every format and request kind against real battles), labels, info boxes, sprite feet (`footOrigin`), text styles (`UiText`), asset keys and preload, the evolution sequence and EvolutionScene under the Phaser mock; the widgets (BattleInfo, BattleFieldView, AbilityBar, FightMenu; the shared party widgets MonCard, MonDetailPane, SummaryScreen, PartyScreen and LearnMoveScreen in `party/`) and BattleScene under the fake scene systems (every format, wild / trainer / catch / boss / raid / horde playthroughs, back-outs and refusals, the learn-move, PP-item and catch screens, FOV, theme, volume, resize, errors) |
| `e2e/*.spec.js` (Playwright) | harness page and Phaser dev page in headless Chromium; `scenes.spec.js` also plays a battle with the mouse alone (hover tooltips, menu clicks, right click back, a target picked by clicking its box) and a battle and an evolution on a virtual gamepad (`installGamepad`, `padPress`, `padStick` in `e2e/fixtures.js`: a fake `navigator.getGamepads` whose `timestamp` must be `performance.now()`, or Phaser ignores the pad); `moveAnims.spec.js` checks moves play their own animation; `gallery.spec.js` checks the UI gallery and its rows (`@gallery`, `@align`) |
| `phases/MovePhase.test.js` | move behaviour translated from PokeRogue's move tests with Gen 3 (and some Gen 1) expectations: status and immunities, sleep/freeze/paralysis/confusion, residuals, stat stages, multi-hit, fixed damage, OHKO, drain/recoil, Explosion, Minimize/Stomp, Recover/Rest, Fly/Gust, Hyper Beam, Thrash, Wrap trapping, Protect, weather |

## Battle assets

`src/scenes/battle/publicAssets.test.js` checks the asset links in `public/` against the `worlds/_base` submodule: each
link resolves, and every path `scenes/battle/assets.js` builds is present (Pokémon sprites, icons and cries for #1–386, balls and their
throwing art, type and category icons, backgrounds, sounds, music, effects, move animations, trainer sprites, and the pictures of Safari Zone
battles, the ghost and the party screens). It is skipped until the submodule is checked out (`git submodule update --init`). A missing file
world-base doesn't ship yet goes in `KNOWN_MISSING`, and a test fails once that file arrives, as a reminder to remove the entry.
The e2e `scenes.spec.js` checks that a trainer preset loads its sprite and that the harness lists the trainer sprites.

## Every move

`phases/EveryMove.test.js` has a test for every Gen 1–3 move, keyed by its `getMoveDef` name in `MOVE_TESTS`, so a move whose
effect breaks fails by name. Default battle: the player's Mew (level 60) against a wild Kangaskhan (level 50) using Splash;
Ghost moves use a Mew foe. Each test checks what the move does, not just that it deals damage: stat stages, status, volatile
tags (by `volatile:add` event, since some end within the turn), crit roll range (high-crit moves roll out of 8), priority
order, hit counts, fixed damage, drain / recoil amounts, charge and recharge turns, weather and side conditions. The file's `battle()`
helper records every rng call, so `h.rolls(label)` shows whether and how a roll was made (always-hit moves make no accuracy roll).

Every Gen 1–3 move has a test; `PENDING` (milestone → move names, shown as todos) is empty. Coverage tests fail when a
Gen 1–3 move has neither a test nor a pending entry, or when a name does not resolve.

## Generation differences

Moves that behave differently between Gens 1–3 are listed in data's `src/moves/genDifferences.js`
(`GEN_DIFFERENCES`: `moves`, `gens`, `rules` per gen, optional `pending` milestone). Three tests keep it honest:

1. **data `moves/decompMoves.test.js`**: type, power, accuracy, PP and category of every Gen 1–3 move against
   pokered / pokecrystal / pokeemerald (skipped when `../decomps` is missing). Stat differences are covered here,
   so the registry lists behaviour only.
2. **data `moves/genDifferences.test.js`**: every move whose attrs or priority differ between generations is in the
   registry, as is every move using an attr that branches on the generation inside `apply()` (`GEN_BRANCHING`,
   with the generations each attr changes at; add an attr there when you give it a generation branch).
3. **battle `phases/GenDifferences.test.js`**: a scenario per entry (keyed by its first move) and generation.
   A coverage test fails when an entry without `pending` lacks a scenario for one of its gens, or a scenario has no entry.

When a pending behaviour is implemented, drop `pending` from its entry and add the scenarios.

## Generation docs

[docs/gen1](gen1/moves.md), [gen2](gen2/moves.md) and [gen3](gen3/moves.md) each hold `moves.md` and `abilities.md`: every
move and ability of that generation as data gives it, with a validity check per row. [gen4](gen4/abilities.md) and
[gen5](gen5/abilities.md) hold `abilities.md` only: the abilities that generation adds and the older ones it changes. They are generated, not hand-written:
`src/engine/testing/genDocs/genDocs.js` builds them and `genDocs.test.js` gathers the evidence.

```bash
npm run docs:gen    # rewrite docs/gen*/ from data (UPDATE_GEN_DOCS=1)
npm run docs:check  # fail if a page is stale or a row is invalid; also runs EveryMove, GenDifferences, the ability tests
                    # and data's move / ability / mechanics tests the rows rely on
```

| Page | Checks per row (❌ fails the check, ⚠️ is reported) |
|---|---|
| `gen<N>/moves.md` | **Decomp**: type, power, accuracy, PP and category against pokered / pokecrystal / pokeemerald (data `moves/testing/decompMoves.js`, shared with `decompMoves.test.js`). **Wired**: the effect has attrs in data's registry and the move is marked implemented (`partial` ⚠️). **Battle test**: a test in `EveryMove`'s `MOVE_TESTS` (read from the file's source; a `PENDING` move ❌), plus the `GenDifferences` scenario and its rule when the move behaves differently in that generation |
| `gen3/abilities.md` | **Decomp**: the ability is in pokeemerald under the same name (data `abilities/testing/decompAbilities.js`; Cacophony, which no Pokémon has, is left out). **Wired**: `getAbility(key, 3)` has attrs; the kind (`attrs`, `formula`, `no battle effect`) and where a formula reads it. **Tests**: test files in battle and data naming the ability; none ⚠️ (a name search, so a hit shows where to look rather than proving coverage) |
| `gen1/abilities.md`, `gen2/abilities.md` | `getAbility` returns null for every ability (the `abilities` feature is off before Gen 3) |
| `gen4/abilities.md`, `gen5/abilities.md` | **Decomp**: the ability is in pokeplatinum's / pokebw2's `generated/abilities.txt` (data `loadDecompAbilityKeys`). **Wired**: attrs that work under `abilityGen` = that generation (`later:` names an attr a later one adds). **Tests**: as for Gen 3. A second table lists the older abilities with an attr starting or stopping in that generation (`since` / `until`) or a formula note naming it |

Without `../decomps` the Decomp column can't be filled, so the up-to-date tests are skipped; the other checks still run.
Run `npm run docs:gen` after changing move or ability data, `EveryMove`, or `GEN_DIFFERENCES`.

Locked turns (charge, recharge, rampage) play without a request, so after `fight()` the battle may be several
turns further on; check `h.battle.turn`. Ability tests translated from PokeRogue are in `abilities/pokerogue.test.js`; the engine glue for the Gen 4 / Gen 5 abilities (hooks, formula inputs, `abilityGen` versions) is in `abilities/gen45.test.js`.
