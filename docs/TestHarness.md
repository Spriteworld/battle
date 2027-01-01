# Battle test harness

A browser page for driving the headless engine by hand, with no Phaser involved. Set up a battle, answer its requests,
force rolls, undo, read the message and event logs, and export or import exact replays. It is the quickest way to
check a move or a bug report against the real engine before writing a Jest test for it.

```bash
npm run dev           # then open http://localhost:8087/harness.html
npm run build         # dist/harness.html ships next to dist/index.html
```

**Open in Phaser** (toolbar) plays the current setup, or the running battle with its seed, in the Phaser BattleScene:
it stores the config in `localStorage` (`PHASER_CONFIG_KEY`) and opens `index.html?from=harness`, whose launcher bar
(preset, seed, theme, speed, background, FOV, music and SFX volume) is described in [Scene.md](Scene.md#dev-page).

URL options: `?preset=<id>` picks the setup preset; `?fresh=1` drops the autosaved battle (and removes itself from the
URL, so a reload keeps the battle you start next).

## Using it

- **Setup:** pick a preset or set generation, format, type, weather, seed and the trainer name. Weather set here
  lasts the whole battle (no countdown); any weather in any generation, as on the game's maps.
  The Gen menu runs 1–9. Teams are Pokémon Showdown
  team text, so a team exported from Showdown's teambuilder pastes straight in:

  ```
  Sparky (Pikachu) (M) @ Light Ball
  Ability: Static
  Level: 50
  EVs: 252 SpA / 4 SpD / 252 Spe
  Timid Nature
  IVs: 0 Atk
  - Thunderbolt
  - Hidden Power [Ice]

  Pidgey
  Level: 5
  HP: 3
  Status: psn
  - Gust
  ```

  One block per Pokémon with a blank line between them; `===` team headers are skipped. Showdown's defaults apply:
  Level 100, IVs 31, EVs 0 (Gen 1/2: 252). Also read: nickname, gender `(M)`/`(F)`, `@ Item`, `Ability:`,
  `Shiny:` (`Shiny: Yes`: the battler card shows a ★ and the shiny sprite, the party screen the shiny icon), `Happiness:`, `X Nature`. Gen 1/2 values are converted to the engine's units: DV = ⌊IV / 2⌋, stat
  experience = EV² (252 → 63504, the same stat as 65535); `Spc` sets both special stats (in Gen 1 `SpA` does too).
  Harness-only lines set battle state: `HP: 12`, `Status: par` (slp, psn, tox, brn, par, frz) and `Boss: 3`
  (boss HP segments, `spec.boss`; on in the boss and raid formats). `Boss: 3 (2 actions)` also gives the boss
  two actions a turn (`actionsPerTurn`). `Passive: Intimidate` sets the PokeRogue passive (`spec.passive`) and
  `Passive: None` turns the species' own off; they apply where passives are on (the **Passives** field, or a boss).
  `Pokerus: Infected` / `Cured` / `None` sets Pokérus (`spec.pokerus`: `{strain: 1, days: 4}` / `{strain: 1, days: 0}`); the
  summary shows the PKRS pill or the cured face, and the after-battle roll counts it (Gen 2+).
  `Hidden Power [Type]` is read as Hidden Power; its type comes from the IVs. `Tera Type: Fire` (or `Stellar`) sets
  `spec.teraType`, the type it Terastallizes into (default: its first type). Dynamax Level, Gigantamax
  and Pokeball are ignored; any other unknown line is an error. Names are looked up by data/ in any spelling
  (`Mr. Mime`, `Nidoran-F`, `Ho-Oh`; renamed moves like `Vise Grip` / `Hi Jump Kick` via `MOVE_NAME_ALIASES`).
- **Layout:** the page is laid out like the games. From top to bottom:
  1. **The arena.** The enemy is top right and the player bottom left, on a `public/battlescene/` background and platform.
     The background is cosmetic and follows the weather: `water` for rain and heavy rain, `rocky` for sandstorm, `cave1` for hail and snow,
     otherwise `field`.
  2. **The command bar.** A text box shows the last step's messages, with the commands under it. The force-rolls panel
     sits beside the command bar.
  3. **Messages / Events / Replay tabs.**
- **Arena:**
  - Each active battler has a game-style info box: name, level, status, HP bar, HP numbers, types, non-zero stages and
    volatile tags. The foe's HP numbers show when you hover over the arena.
  - Each battler's sprite stands on a platform.
  - Each side has party balls (fainted ones are grey) and its bench names.
  - A strip at the top shows the turn, the weather and the side conditions with their turns or layers.
  - Doubles and triples get smaller boxes. A side with more than three on the field (`.hx-many`: a horde's foes, a raid's
    players, both 6v6 sides) puts a compact box above a small sprite.
- **Commands** work like the games, one Pokémon at a time. "What will BLAZIKEN do?" over the action menu:
  **FIGHT / BAG / POKéMON / RUN**.
  - **FIGHT** opens the move list (type and PP on each; disabled moves greyed out), then a target screen when the
    move has a target choice (doubles and up: foes on one row, your own side on another). With no PP left FIGHT
    uses Struggle; Gen 1 partial trapping's FIGHT continues the attack. Where the request slot has
    `canTerastallize`, a **Terastallize ▸ TYPE** toggle sits above the moves: on, the chosen move's command carries
    `terastallize: true` (kept through the target screen), and the chosen line says so. One Pokémon a trainer a turn
    can have it on, and once one Terastallizes the toggle is gone for the battle. A Terastallized battler's card shows
    a **TERA type** badge and its new types.
  - **POKéMON** opens the party screen: a card per Pokémon with its HP bar and status. Only benched, standing ones
    can be picked; the rest say why (in battle, fainted, chosen, can't switch now).
  - **BAG** sorts the usable items into Poké Balls, Medicine (medicine and PP items) and Battle items, each with
    its count less the ones already chosen this turn. A ball or battle item is used at once; medicine asks which
    Pokémon, and an Ether-type item then asks which move (the request's `ppOne`). Greyed out when the bag is empty.
  - **RUN** is greyed out where running isn't allowed (trainers, boss and raid battles, trapped).
  - **Back** steps out of a screen; on the action menu it takes back the previous Pokémon's choice ("Back to
    BLAZIKEN"). Choices made so far this turn are listed above the menu. The turn is submitted once every slot
    has one.
  - **SHIFT** shows for a triple's edge Pokémon that may move to the centre (the request's `canShift`).
  - A faint replacement or forced switch shows the party screen, one slot at a time.
  - A level-up move with four already known lists the moves to forget (HMs greyed out), with "Don't learn" under them.
  - In a Safari Zone battle the menu is **BALL / BAIT / ROCK / RUN**, with the SAFARI BALLS left above it.

  The setup's **Bag** field fills the player's bag (`poke_ball: 10,
  great_ball: 5`; empty = no bag); the default holds Poké, Great and Ultra Balls and a Master Ball. **Dex caught**
  (species caught; empty = off) turns on critical captures (the `criticalCapture` battle feature, Gen 3+), and
  **Catching Charm** doubles their chance. A critical throw adds "↳ Critical capture!" to the messages. **Horde
  catch** sets the ruleset's `horde.catchWhenOneLeft`: "last one left" (default) or "any of them", where a ball in a
  horde opens a screen asking which wild Pokémon to throw it at. The result lists every catch.

  **Catch EXP** turns on the `catchExp` battle feature (a Gen 6+ rule; off in Gen 1–3): a catch gives EXP as a
  knock-out does.

  **Safari balls** makes it a Safari Zone battle with that many balls (`config.safari.balls`; empty = not one), and
  **Ghost** a Pokémon Tower ghost: "unidentified" or "Silph Scope" (`config.ghost.unveiled` false or true). Both are
  for wild singles.

  **Passives** sets `options.extras.passives`: "bosses only" (default; bosses always have theirs) or "everyone",
  where every Pokémon gets its PokeRogue passive (see [BattleTypes.md](BattleTypes.md#passives)).

  **Ability gen** sets the `abilityGen` battle feature: "the battle's" (default) or Gen 3 / 4 / 5, which picks the
  version of every ability (Gen 5 Sturdy, 30% Static …; [BattleFeatures.md](BattleFeatures.md)). Gen 4 and 5
  abilities work at any setting; a team's `Ability:` line can name one for any Pokémon.

  **Tera** sets the `terastallization` battle feature: Gen 9+ (default), on or off. On, each trainer can
  Terastallize one Pokémon a battle (the FIGHT toggle; the AI Terastallizes its last Pokémon, its ace, or its last one
  standing). Rules: [BattleFeatures.md](BattleFeatures.md). Tera Blast takes the Tera type.

  **Trainers** (`human, ai, ai, ai`; empty = one plain party) gives the player's side one trainer per controller
  (`config.player.trainers`, ids `p1` …, names `P1` …): one, or one per player slot. The player team is dealt out in
  turn (trainer 1 gets Pokémon 1, 5 …, trainer 2 gets 2, 6 …) and every trainer gets the Bag. Only human slots are
  asked; prompts name the trainer ("What will BLAZIKEN do? (P1)"), cards and the bench show the owner, the bag
  screen is the slot's trainer's own bag, medicine goes on that trainer's Pokémon only, and a waiting raid revival
  shows "back at the end of turn N" on the bench. The **Trainers** panel next to the forcing panel hands each
  trainer to the AI or takes it back (`battle.setController`: a raid player dropping out or joining back; the log
  adds "↳ p2 is now played by the AI"). With nobody human left, the AI plays on to the end. A won raid opens the
  catch screen: each human trainer with a ball picks one to throw at the boss, or "Don't throw"; the result names
  who caught it and lists each trainer's EXP and catches.
  **Enemy AI** picks the enemy's AI preset (`enemy.ai`; default = `random`), **AI flags** adds flags or removes
  them with a leading `-` (`switching, -items`), and **Enemy items** lists the enemy trainer's items
  (`hyper_potion, x_attack`, up to 4, trainer battles). See [AI.md](AI.md). The preset `trainer-ai-gen3` is a Gen 3
  gym leader (ROXANNE, `gym_leader`) with X Defend, Super Potion, Full Heal and Hyper Potion.
  **Sprite** is the enemy trainer's battle sprite (`enemy.sprite`): a name from `public/characters/trainer`
  (character's `worlds/_base/characters/trainer`), suggested as you type and previewed next to the field, or a path or URL.
  `vite.config.js` lists the names as the `virtual:trainer-sprites` module. The Phaser page shows the sprite in the battle
  intro. The `trainer-gen3`, `catch-trainer` (Youngster) and `boss-trainer-gen3` (Steven) presets set one.
- **Force the next rolls:** quick buttons (hit, miss, crit, no crit, max/min damage, secondary effect yes/no,
  escape yes/no, catch / ball breaks / critical catch; the damage roll follows the generation) and a free form for any rng label (`sleepTurns`, `multiHit`,
  `confusion` …). Queued values are listed until a roll uses them.
- **Undo / Restart / New battle:** undo takes back the last response and any forcing queued after it.
- **Logs:** tabs below the commands. Every panel is always in the page, and the closed tabs are `hidden`. "New battle"
  goes back to the Messages tab.
  - **Messages:** messages grouped by turn, with the latest batch highlighted.
    - Under the message that caused it, each `damage` / `substitute:damage` event adds a harness line (orange,
      `damageNote` in `HarnessApp.js`). It names the Pokémon hit, its position, the damage, any non-move cause and the
      HP left: `↳ AGGRON (enemy slot 0): 34 damage, 120/154 HP left`,
      `↳ PIDGEOT (player slot 1): 9 damage from weather, 70/79 HP left`.
    - These lines are not engine text; the engine's messages and event log are unchanged.
  - **Events:** every event, filterable by type.
- **Replays:** the "Replay" tab shows and downloads `{ version, config, steps }`; "Load a replay" on the setup page
  rebuilds the identical battle. Each step is autosaved to `localStorage` (`battle:harness:replay`), so a reload
  restores the battle.

Errors (team text that does not parse, an invalid config, a response the engine rejects) appear in a banner; the
page and the battle are left as they were.

## Code (`src/dev/harness/`)

| File | Purpose |
|---|---|
| `HarnessSession.js` | DOM-free: one `Battle` plus its ordered steps (`{response}`, `{setController: {trainer, controller}}`, `{force, values}`, `{clearForces}`); `submit`, `setController`, `force`, `quickForce`, `undo` (takes back the last response or controller change), `restart`, `toReplay`, `fromReplay`; `FORCES` (quick force buttons) |
| `HarnessApp.js` | The page: plain DOM via a tiny `h()` builder, re-rendered after every action. Every control has a `data-testid`. `configFromSetup` / `setupFromConfig` |
| `showdownTeam.js` | `parseTeam(text, {generation})` / `formatTeam(specs, {generation})`: Showdown team text ↔ MonSpecs. `formatTeam` writes out the IVs/EVs a spec leaves at the engine default (0), so a loaded replay rebuilds the same stats |
| `presets.js` | Setup presets grouped by `CATEGORIES` (see below); each has an optional `description` (shown under the menu) and `weather` |
| `main.js`, `harness.css`, `/harness.html` | Entry, styles, page (a second Vite input) |

## Presets

| Category | Presets |
|---|---|
| Basics | Gen 3 wild single, trainer single, trainer double, double in rain, gym leader AI with items (`trainer-ai-gen3`), shiny Pokémon (`shiny-gen3`: shiny Treecko and Mudkip with a plain Torchic, against a shiny wild Gyarados) |
| Battle formats | Gen 3 trainer triple (3v3), wild horde (1v5), horde: catch any of them, wild boss (2v1), trainer boss (2v1), wild raid (4v1), trainer 6v6 (`sextuple`, six on the field a side) |
| Weather | rain, harsh sun, sandstorm, hail (all permanent), Rain Dance vs Sunny Day, Primordial Sea vs Drought (Gen 6), strong winds (Gen 6), fog (Gen 4), snow (Gen 9), and the maps' own wind and volcanic ash |
| Status | Burn and Toxic, paralysis, sleep (Spore, Snore, Rest), Gen 2 status (freeze thaw, Toxic) |
| Volatile effects | confusion, Leech Seed + Wrap + Rapid Spin, Nightmare + Dream Eater, Stockpile / Spit Up / Swallow, Perish Song |
| Field | Spikes + Rapid Spin, Reflect / Light Screen / Safeguard (+ Brick Break), Mist / Mud Sport / Water Sport |
| Generations | Gen 1 wild single, Gen 2 trainer single, Gen 4 / 5 abilities (`abilities-gen45`: Ability gen 5; Moxie, Prankster, Poison Heal vs Gen 5 Sturdy and Justified), Gen 9 Terastallization (`tera-gen9`: Tera Fire Charizard, Tera Stellar Gengar; the AI's ace Gyarados Terastallizes into Ground) |
| PokeRogue extras | Gen 3 passives (`passives-gen3`: Passives set to everyone; table passives, a `Passive:` line and `Passive: None`) |
| Catching | Gen 3 (False Swipe, Spore; Net / Nest / Timer / Dive Balls), critical capture (Dex caught 601 + Catching Charm), catch EXP (`catch-exp-gen3`: Caterpie levels up and is listed to evolve), Gen 2 (Apricorn balls vs a Ponyta), Gen 1 (Thunder Wave vs Pidgey), a trainer blocking the ball, a Pokémon Tower ghost without the Silph Scope (`ghost-gen3`) and with it (`ghost-scope-gen3`), Safari Zone (`safari-gen3`, 30 balls) |

Presets use only moves the engine implements; `presets.test.js` fails when one does not (its `NOT_YET` list, preset id
→ moves, is empty). A new preset gets a test of the mechanic it shows.

Gen 3+ presets name every Pokémon's ability (`Ability:`), choosing the one that does something in that preset
rather than the species' first (Nosepass and Graveler Sturdy, Starmie Natural Cure, Dugtrio Arena Trap, Snorlax Thick
Fat where Immunity would block the preset's Toxic). Without the line a Pokémon gets its species' first ability.
`presets.test.js` checks every Gen 3+ Pokémon names one its species can have. Gen 1 and 2 have no abilities.

**Battle formats.** The Format menu lists every data `FORMAT_LAYOUT` with its slots per side (`triple (3v3)`,
`horde (1v5)` …). Sides with more than three slots draw smaller cards. The format presets run the field layouts only:
triples use Gen 5 adjacency (an edge's target picker offers only the battlers it reaches) and a triple's edge slots get
a SHIFT button; elsewhere every battler can reach every other. The raid preset has four trainers (you and three AI;
the **Trainers** field above; [BattleTypes.md](BattleTypes.md#raids)). The engine's own checks show in the error banner (horde and
raid are wild only). The harness is a test tool, not a world: its battles use `TEST_RULESET`, which allows every format
in any generation (a world's ruleset decides that in the game; [BattleTypes.md](BattleTypes.md#rulesets)).

**Boss health bars.** A boss (`Boss: N` in its team text) gets a purple card with a BOSS badge, one health bar per
segment (lowest on the left, filled from its own share of the HP) and a "Shields: x of y left" line (with
"· 2 actions a turn" for a boss with more than one action). A broken
shield's bar goes dark, even if healing refills it. The message log adds "↳ AGGRON's shield broke! (1 of 2 left)"
for each `boss:segment-break`. Presets: `boss-gen3` (wild level-88 Aggron, 3 bars, against Metagross and Swampert, tuned so a bar takes two hits; watch its stats rise as they break),
`boss-trainer-gen3` (the trainer's Salamence has 2 bars, no boosts) and `raid-gen3` (level-50 Metagross, 5 bars, 2 actions a turn, against four trainers with two level-50 Pokémon each).

Why steps rather than `battle.serialize()`: the engine's command log holds responses only, so a battle that used forced
rolls would not replay. Steps keep both in order, and undo is a rebuild from the steps minus the last response.

## UI gallery

`gallery.html` mounts the shared party UI (`PartyScreen` and its `SummaryScreen`, and `LearnMoveScreen`; docs/SharedPartyUI.md) straight
from fixture Pokémon, with no battle to boot and no keys to press. The row-alignment tests
open it.

```bash
npm run dev   # then open e.g. http://localhost:8087/gallery.html?ui=summary&team=moves&page=stats&theme=dark
```

| Parameter | Values (default first) |
|---|---|
| `ui` | `party`, `summary`, `learn` |
| `move` | `learn` only: the row the cursor is on, 0–4 (0–3 the known moves, the first of them one that can't be forgotten; 4 is DON'T LEARN, which shows the new move) |
| `team` | `sizes`, `status`, `moves` (`GALLERY_TEAMS` in `src/dev/gallery/fixtures.js`) |
| `mon` | party index 0–5 (clamped to the team): the card highlighted, or the Pokémon summarised |
| `page` | `info`, `stats`, `moves` (summary only) |
| `theme` | `dark` (`DEFAULT_THEME`), or any `themeKeys()` key |
| `layout` | `battle` (384×216, zoom 5), `character` (character's 392×292 party rect, integer zoom 3) |
| `gen` | 3 (URL only) |

The teams are Showdown text, built into battlers by the engine and converted with `battlerToMonView`, so the screens
get what a battle gives them. A parameter it can't show throws (`Gallery: team "nope" is not one of …`) and the page
stores the error in `window.__galleryError`.

Once the textures and the font have loaded and the screen has drawn, `window.__galleryReady` is true. `window.__gallery`
then offers:

| Member | |
|---|---|
| `show(patch, {draw})` | merge `patch` (the parameters above) over the current state, rebuild the screen and resolve once it has drawn (`draw: false` resolves at once, for measuring) |
| `handle(action)` | send a UI action (`up`, `down`, `left`, `right`, `confirm`, `cancel`); resolves with `{mode, index, page}` |
| `alignment(tolerance)` | the rows of what is shown and the ones out of line (`src/dev/gallery/alignment.js`) |
| `checkAlignment(states, tolerance)` | `show` each patch in turn without drawing and list the states with rows out of line |
| `state`, `party`, `game` | the state shown, the `PartyScreen` (`LearnMoveScreen` for `ui=learn`), the Phaser game |

`e2e/fixtures.js` wraps it: `openGallery(page, state)`, `showGallery(page, state)`, and `describeFailures` for a
readable assertion message.

## Showdown replays

`/showdown/` (`showdown/index.html`, `src/dev/showdown/`) plays a finished [Pokémon Showdown](https://pokemonshowdown.com)
battle through `BattleScene`. Put a replay's address, or its id, in the box. The page fetches the address with `.log`
on the end: replay.pokemonshowdown.com serves the raw battle protocol there (`|switch|…`, `|move|…`, `|-damage|…`),
to any origin. A raw log pasted into the box plays too.

```bash
npm run dev   # then open e.g. http://localhost:8087/showdown/?url=https://replay.pokemonshowdown.com/gen3ou-2729004018
```

| Parameter | Values (default first) |
|---|---|
| `url` | a replay address (`https://replay.pokemonshowdown.com/<id>`, with or without `.log`) or a short link (`https://psim.us/r/<id>`), or an old `pokemonshowdown.com/replay/<id>` address, or a bare id (`gen3ou-2729004018`, `smogtours-gen4ou-1001441`) |
| `side` | `p1`, `p2`: whose side is the player's (shown from behind). Without it, a `?p2` on the replay's own address picks `p2` |
| `theme` | `auto` (per generation), or any `themeKeys()` key |
| `speed` | `1`, `2`, `4`, `20`; changing it speeds up the battle under way (`BattleScene.setSpeed`) |
| Pause (button) | holds the replay where it is (`BattleScene.setPaused`); click again (▶ Resume) to go on. The status line says `paused`. Loading a replay or changing the side, theme or background starts unpaused |
| `background` | `random` (a new field for every battle, never the last one twice, named in the picker), or any `BACKGROUNDS` key |

The page keeps its own volume (`showdown:volume` in localStorage): music 0% and sound effects 10% until changed.
Both players are named on their ball trays: the opponent's as a trainer's, and the followed player's through the
scene's `playerName` launch data (only this page passes it, so the player's tray carries no name elsewhere).
Each tray shows the whole team even when part of it never comes out: without team preview (random battles, older
formats) the log only names the Pokémon that switch in, so the rest of `|teamsize|` are balls marked `???`. The usual
visibility still holds: an enemy's ball reads `???` until it has been out.

Nothing is simulated. `buildReplay(text)` (`showdownLog.js`) turns the log into the engine's event stream
(docs/Events.md), and `createReplayDriver` hands the whole stream to the scene as a driver whose `start()` ends the
battle. The scene therefore never asks for a command, and the replay shows exactly what the log says happened, with the
log's exact HP and damage.

- **Text:** the engine's templates where there is one ("Foe X", moves in capitals); Showdown's own `|message|` lines
  are passed through as they are.
- **Formes:** a forme with its own sprite (Megas, Primal Reversion, Gen 4–6 formes; `FORM_SPRITES`, PokeAPI form ids)
  plays as a `transform`. The page's `BattleScene` subclass preloads those sprites.
- **Terastallization:** `|-terastallize|` plays as `tera:activate`, with PokeRogue's Terastallize animation and Tera
  look (docs/Scene.md#pokerogue-effects). The Tera type stays for the battle: a later switch-in (or `tera:` in its
  details) carries it.
- **Not shown:** Dynamax and Z-Moves are text only (`|-zpower|`, `|-zbroken|` have their lines). Protocol lines the translator has no use for are listed in
  `replay.unhandled` and logged to the console.

Singles, doubles and triples are read from `|gametype|`. The tests replay a short Gen 6 log, and also every
`../other/showdown/*.log` when that folder exists. Each of those logs must translate with no unhandled line and play
through the view, and every sprite it shows must exist in `public/pokemon`.

## Frontend tests

| Suite | Runner | What it checks |
|---|---|---|
| `src/dev/harness/showdownTeam.test.js` | Jest (node) | full Showdown sets, defaults, blocks and headers, Gen 1/2 conversion, stats match Showdown's, harness lines, `Tera Type:` (Stellar, round trip, unknown types), errors with line numbers, round trips (every preset; replay specs keep their stats) |
| `src/dev/harness/presets.test.js` | Jest (node) | catalogue (unique ids, categories, every move implemented, every Gen 3+ Pokémon names an ability its species has (any known ability in a preset with Ability gen or past Gen 3), every format has a preset); each format preset fills its layout and plays to the end; one test per preset mechanic with forced rolls and a Splash-only enemy where needed: permanent weather, rain Surf ×1.5, sun Solar Beam, sand/hail chip and immunities, Rain Dance 5 turns, the later weathers (Primordial Sea blocking Drought and lifting on switch-out, Fire fizzling, strong winds, fog and snow, any weather in any generation), burn 1/8, Toxic n/16, Thunder Wave + Ground immunity, Spore/Snore, confusion self-hit, Leech Seed, Wrap + Rapid Spin, Nightmare + Dream Eater, Stockpile/Spit Up/Swallow, Perish Song, Reflect + Brick Break, Light Screen ×0.5, Mist, Gen 3 / 2 / 1 catches and wobble text, a critical capture's one wobble, a trainer blocking the ball, undo returning the ball, `catch-exp-gen3`'s EXP, level-up and pending evolution after a catch; the gym leader AI's X Defend and the AI flags / items fields round-tripping; `passives-gen3`'s passives and their `ability:show`; the Ability gen field round-tripping and `abilities-gen45`'s Gen 5 Sturdy (and the Gen 3 one at Ability gen 3); `tera-gen9`'s Terastallization (the player's and the AI ace's) |
| `src/dev/harness/HarnessSession.test.js` | Jest (node) | every preset plays to the end; forcing steps; invalid responses record nothing; undo; replay gives the identical log with forcing |
| `src/dev/harness/HarnessApp.test.js` | Jest (jsdom, `@jest-environment jsdom` docblock) | setup form and presets, damage notes (category groups, description, weather, the trainer sprite field), error banner, moves and HP, forcing, stages, undo, run, win, switching, faint replacement, doubles one slot at a time and Back, the command menu (Back out of screens, the party screen's notes, RUN greyed out in a trainer battle, bag pockets, a Potion's party pick, an Ether's move pick), target rows (foes / your side), the format menu, a horde's five cards and target picks, a raid's four commands and a greyed-out RUN (and in the boss preset), raid trainers (the Trainers field dealt out and parsed back, 1 human + 3 AI with an owner-only faint replacement, 2 humans + 2 AI with their own bags and medicine, dropping out / joining back with undo and replay, everyone dropping out, the raid catch screen), a 6v6's six commands and eleven targets, Ball buttons and a caught result, a horde ball's target screen, the Bag field, Dex caught / Catching Charm and the critical note, the Safari balls field with its four commands and a catch, the Catch EXP field, the Passives field and `Passive:` lines, boss health bars (bar count, BOSS card, the shield-break note), a learn-move prompt that won't forget an HM, a triple's SHIFT, Terastallization (the FIGHT toggle in Gen 9, the Tera field on / off, one a trainer in a double through the target screen, the TERA badge), the arena background following the weather, shiny (`Shiny: Yes` round trip, the card's ★ and shiny back / front sprite, plain cards without, the party screen's shiny icons, a switch swapping the shiny state, a caught shiny marked ★ in the result, the `shiny-gen3` preset), the Messages / Events / Replay tabs, format errors, event filter, autosave/restore, replay load, Open in Phaser (setup or running battle's config stored, page opened) |
| `src/dev/gallery/{fixtures,alignment}.test.js` | Jest (node) | the gallery's teams build into mon views; rows are grouped and measured against the tolerance |
| `src/dev/showdown/showdownLog.test.js` | Jest (node) | log lines, replay addresses and short links, the log turned into events from either side (Mega Evolution, Substitute, Rest, Terastallization, Z-Power …), the replay driver, and the saved logs in `../other/showdown` |
| `e2e/harness.spec.js` | Playwright (Chromium) | the same flows in a real browser: a battle to the end, sprites load (and `shiny-gen3`'s shiny sprites and party icons), forced miss, a sandstorm preset, doubles + undo, the action menu and Back, faint replacement, reload restore and `?fresh=1`, replay download and load, error banner |
| `e2e/gallery.spec.js` | Playwright | the UI gallery opens on the state its URL names and rejects one it can't show; `@align`: every row of the cards and the three summary pages lines up within a canvas pixel, for every fixture team and Pokémon, both themes and both layouts (docs/SharedPartyUI.md#rows) |
| `e2e/scenes.spec.js` | Playwright | the Phaser dev page: BattleScene boots with its background; `shiny-gen3` loads the shiny sprites and icons and its party screen shows the shiny icons; `?evolve=1,2` loads both sprites and a cancel reports `didEvolve: false`; a wild single played to a win by keyboard (`battle-complete` and the status line), BAG → Great Ball catches (the bag's balls preloaded), RUN escapes, a trainer double with a target pick played to the end, the touch pad (`?touch=1`, hidden on a desktop pointer) opens FIGHT with A, backs out with B and reaches BAG, the launcher's preset/seed restart, the Music/SFX sliders change a running scene's volume and survive a reload, the FOV slider re-lays a running 6v6 out at once, the ability bar slides in tagged PASSIVE (`passives-gen3`), the harness's Open in Phaser starts the same battle and seed; a trainer preset loads its trainer sprite, and the harness offers the sprite names; a gamepad drives a battle and the evolution scene; the mouse drives a battle (hover, clicks, right-click back) and picks a double's target; Up from the moves reaches BACK with the keys |
| `e2e/moveAnims.spec.js` | Playwright | moves play their own animation, and Fly keeps its user out of sight until it strikes; the Gen 9 moves play theirs, and Snowscape plays Hail's |

```bash
npm test               # Jest (engine + harness unit/jsdom tests)
npm run test:e2e       # Playwright: starts Vite on port 8089 (reuses one already running there)
E2E_PREVIEW=1 npm run test:e2e   # build dist/ and test the production build via vite preview
npm run test:all       # both
```

Every Playwright test fails on any uncaught page error or `console.error` (the `errors` fixture in `e2e/fixtures.js`).
`package-lock.json` holds Playwright at 1.64.1 (Chromium revision 1248); a fresh machine needs `npx playwright install chromium` once.
Failure traces land in `test-results/` (`npx playwright show-trace <trace.zip>`).
