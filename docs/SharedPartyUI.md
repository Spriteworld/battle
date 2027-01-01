# Shared party UI (battle ↔ character)

The battle's party screen and character's pause-menu party screen are the same widgets, built from the UI kit
(docs/UI.md) and exported from `@spriteworld/battle`. They follow the Window Theme option (light / dark) in both
places ([character MenuThemes.md](../../character/docs/MenuThemes.md)). The battle's unit frames (`BattleInfo`) and the party cards draw their HP bar, EXP bar and status badge with
the same code.

## Pieces

| File | What |
|---|---|
| `src/scenes/party/monView.js` | Pure. The **mon view** shape the widgets read, `battlerToMonView` (an engine battler view → mon view), `natureEffect`, `statRows`, `ivMax` / `evMax`, `trainerMemo`, `describeMove`, `eggMonView` / `eggHatchText`, and the marks given in the PC (`MARKS`, `marksText`). |
| `src/scenes/party/partyLayout.js` | Pure. Where everything goes for a rect: the card column, the detail pane, the prompt window, the sub-menu, the summary pages. |
| `src/scenes/battle/unitFrame.js` | The unit-frame drawing shared by `BattleInfo` and `MonCard`: `drawHpBar`, `drawExpBar`, `drawStatusBadge` (returns the badge with its `width`), `drawPokerusMark` (the PKRS pill or the cured face; `POKERUS_MARK`), `drawMarkBadge` (a card's `mark`). |
| `src/scenes/party/MonCard.js` | One party card: a unit frame (info window, name, gender, level, HP bar and numbers, status badge) with the Pokémon's icon, aimed at `ICON_ART_SCALE` (1.35×) its box (`cardLayout`'s `icon.art`; the 68×56 icons' clear margins absorb it) but drawn at a whole number of canvas pixels per icon pixel (`iconScale`: the nearest to that size that fits the card's height, at least 1; the card reads the camera zoom times its containers' scale), so the pixel art stays even (2× in the battle at 1920×1080, 1× in character's pause menu), and its shiny icon (`pokemon/icons/shiny/<id>.png`) plus a ★ in the card's top-left corner when `shiny`. No Pokérus mark (only the summary shows it). A view's `mark` is a badge under the status badge (`drawMarkBadge`). |
| `src/scenes/party/MonDetailPane.js` | The detail pane: name, gender (★ when shiny), level, types, item, HP, stats (value, nature ▲▼, IV bar), moves with PP, ability and nature. |
| `src/scenes/party/SummaryScreen.js` | The summary: INFO / STATS / MOVES pages for one Pokémon, as the Emerald expansion and PokeRogue lay them out; ◄► (or L / R, or a click on a tab) change page, ▲▼ change Pokémon, confirm cycles STATS' IV / EV views or picks a move for its description (and, with `onSwapMoves`, swaps two moves). |
| `src/scenes/party/MovesPane.js` | CHANGE MOVES, where the detail pane is: the known moves, the list of those it can use, and the picked one's category, power, accuracy and description. |
| `src/scenes/party/PartyScreen.js` | The party screen: the six cards in a column, the detail pane, the prompt, the action sub-menu (SHIFT / SUMMARY / CANCEL in battle; the pause menu's items are under [Character wiring](#character-wiring)), swapping and the summary. |
| `src/scenes/party/LearnMoveScreen.js` | Learning a move with four known: the moves, and what the one to forget and the new one do. |
| `src/scenes/party/partyArt.js` | FireRed's pictures for the cards and the summary (`PARTY_ART`, `ui/party/`) and the themes that draw them over the player's: `cardTheme`, `summaryTheme(…, page)`; `loadPartyArt` fetches them. Until they are in, everything is drawn in the player's theme. Under a dark theme the pictures (cards, their ground and the summary) are tinted and the summary's words are the theme's (`ui/darkPictures.js`). |
| `src/scenes/party/ground.js` | The teal panel behind the cards. |
| `src/scenes/party/textureLoader.js` | `ensureTexture(scene, {key, path}, {basePath, done})`: whether the texture is there now; otherwise it is loaded and `done(key)` called (party icons and front sprites that the scene has not loaded). `keepFirst` stops a second scene's copy of the same picture from logging an error. |

`PartyMenu` (the old 2×3 battle grid) is gone; `BattleScene.party` is a `PartyScreen`.

## Learning a move

`new LearnMoveScreen(scene, { theme, input, screen, rect, basePath, shade, bleed, add })`, then
`open(moves, newMove, { name, index, onPick })` with the mon view's move objects. The list is the known moves with a
DON'T LEARN row under them; `onPick` gets the slot to forget, or null for that row or cancel (don't learn it). `select()` is the same
as a Promise. A move with `forgettable: false` (an HM in character) is dimmed and refused. The cursor's move is in the
FORGET pane, over the NEW MOVE pane. Hosts with their own input call `handle(action)`.

BattleScene uses it for the `learnMove` request. Character uses it wherever its `overworld-teach-move` event
is sent: a script's `teach_move`, a Rare Candy's level and `PokemonServices.js` (`src/utilities/pickMoveToForget.js`); and for TMs and HMs (`BagTeamPickScreen`), with `learnMoveViews` of
`monViewAdapter.js` building the views.

## The mon view

Plain data; both projects build it. Missing optional fields hide their row.

```js
{
  name: 'TREECKO', species: 252, forme: null, level: 7, gender: 'MALE' | 'FEMALE' | null, shiny: false,
  hp: 20, maxHp: 24, status: 'POISON' | null, types: ['GRASS'],
  exp, expLevel, expNext,                       // optional: the EXP bar and STATS' EXP rows (expNext = expLevel, or null, at the cap: NEXT LV. 0, and the level in the theme's `levelCap` colour)
  stats: { attack, defense, spAttack, spDefense, speed },   // optional (Gen 1 may give `special`)
  ivs: { hp, attack, defense, spAttack, spDefense, speed }, // optional; ivMax 15 (Gen 1/2) or 31
  evs: { hp, attack, defense, spAttack, spDefense, speed }, // optional: STATS' EV view; evMax 65535 (Gen 1/2, `special`) or 255
  nature: 'ADAMANT' | null, ability: 'OVERGROW' | null, item: 'ORAN BERRY' | null,   // display text
  abilityDescription: 'Ups GRASS moves in a pinch.',  // optional: under the ability on INFO (data's abilityDescription)
  moves: [{ name: 'POUND', type: 'NORMAL', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35,
    description: 'Pounds the foe with forelegs or tail.' }],   // description: shown when the move is picked
  selectable: true,                              // battle only: false dims the card (fainted / in battle)
  note: null,                                    // a word in place of the HP and status ('ABLE' / 'NOT ABLE' / 'LEARNED': the bag's TM and evolution stone check)
  mark: null,                                    // a word in a green badge under the status badge, beside the HP ('EVOLVE': character's Evolve from Party); tall cards only
  pokerus: 'infected' | 'cured' | null,
  markings: 0,                                   // optional: bits of MARKS (● ■ ▲ ♥), in the corner of the summary's picture
  speciesName: 'TREECKO',                        // optional: the summary's SPECIES row
  otId: '00042', otName: 'RED',                  // optional: the INFO page's OT/ line (otIdText)
  ball: 'great_ball',                            // optional: the ball's item id, its icon in the left column
  metLevel: 5, metLocation: 'ROUTE 1',           // optional: the trainer memo (trainerMemo)
  egg: undefined,                                // an egg: how close it is to hatching; build it with eggMonView(cycles)
  info: [{ label: 'HEIGHT', value: '0.5 m' }],   // optional: extra INFO page rows after the standard ones
}
```

Both projects fill the same fields from the same stored Pokémon, so the summary shows the same rows in the battle and
in the pause menu (character adds a DEATH `info` row for a Pokémon that died). The pages follow the Emerald expansion's summary (INFO, SKILLS, BATTLE MOVES) and PokeRogue's
(PROFILE, STATS, MOVES), and the summary opens on INFO:

- **INFO**: `OT/` with the OT's name (blue) and `ID No.` on the right; SPECIES; ABILITY with its description under
  it; the TRAINER MEMO in the expansion's words (`trainerMemo`: "ADAMANT nature,\nmet at Lv5,\nROUTE 1.", "… met
  somewhere at Lv5." without a place, "ADAMANT nature." without a met level; Gen 1/2 have no nature); POKéRUS; then
  the `info` rows. Type, item and ball are in the left column, the nature in the memo.
- **STATS**: the stats with the nature's ▲ / ▼ (label coloured too), then EXP. POINTS and NEXT LV. (still shown at
  the level cap, with 0) and the EXP bar. Confirm cycles the view, named at the top right: STATS → IVs → EVs (the
  expansion's `P_SUMMARY_SCREEN_IV_EV_INFO`). The IV and EV views show the number and a bar against `ivMax` /
  `evMax`; a maxed one is gold.
- **MOVES**: a line per move, as FRLG's summary lists them: type, name and PP (coloured by `ppColor`). Confirm
  picks the first move (as PokeRogue's move cursor does): ▲ / ▼ move the pick, cancel puts it down. ◄ / ► do nothing
  while a move is picked. Under the list the picked move shows its category, POWER and ACC, then its description
  (under a line with its priority, contact and so on, `moveExtras`, when the `moveInfo` launch option or game rule is on);
  the message box keeps the keys.
  When the host passes `onSwapMoves`, confirm on the picked move takes it up (a frame in the tabs' accent stays round
  it, and `Swap with which move?` shows where the description was), ▲ / ▼ move the pick and confirm swaps the two: the summary calls
  `onSwapMoves(index, a, b)` (the Pokémon's index in the party, the two slots as positions in the view's `moves`) and
  swaps the view's moves unless it returns `false`. Cancel puts a taken-up move back. Battle input has no SELECT
  button, so this is how moves are reordered both in battle and in the pause menu.

The message box's hint follows the page (`SummaryScreen.hint`): `◄► PAGE   ▲▼ POKéMON   X BACK`, with `Z IV/EV` on
STATS and `Z DETAILS` on MOVES, and `▲▼ MOVE   X BACK` while a move is picked (`▲▼ MOVE   Z SWAP   X BACK` with
`onSwapMoves`, `▲▼ MOVE   Z SWAP   X CANCEL` while one is taken up). An egg's is `▲▼ POKéMON   X BACK`. The hints are written for the
keyboard; on a gamepad `keyHint` / `followDevice` (`src/scenes/input/buttonLabels.js`) put in that device's button names.

- **battle**: `battlerToMonView(view, generation, { moveInfo, legendsStatus })` maps a `Battle.getState()` party entry. `Battler.view()`
  carries `stats`, `ivs`, `nature`, `ability`, `item`, `pokerus` (data's `pokerusState` of `spec.pokerus`;
  null in Gen 1), `otId` and `ball` (the stored Pokémon's `tid`, or `ot.tid`, and `ball`; null without), `evs`
  (`evSpec()`), `otName`, `metLevel` and `metLocation` (from the stored Pokémon; null without), `markings` and `forme`, and its moves carry
  `category`, `power` and `accuracy`; `battlerToMonView` adds the ability's description and each move's
  (`moveDetails`). The goldens only print `name L hp/maxHp` for `switch:in`, so they are unchanged.
- **character**: `src/objects/menus/monViewAdapter.js` maps a stored Pokémon (data `StoredMon`) with the world's
  generation (`monStats`, `movePp`, `abilityName` …).

## Layout

With `cardsOnly` the six cards fill the rect (`cardColumn`) and there is no pane or prompt: character's bag shows them
in its left column when an item is used on a Pokémon from there (`BagTeamPickScreen`).

Everything is laid out from a rect (`partyLayout(rect)`), so the same screen fits the battle's 384×216 screen (or
a bigger FOV screen) and character's menu (a 392×292 rect, its 400×300 less a 4 px inset, drawn at scale 2 in its 800×600 menu space):

```
┌──────────────┐┌─────────────────────────────┐
│ card 1 (sel) ││ NAME ♂         [GR]  Lv7    │
│ card 2       ││ HP ▬▬▬▬▬▬▬▬     20/24       │
│ card 3       ││ ATTACK   14 ▲ ▮▮▮▮▮▯ 28     │
│ card 4       ││ …                            │
│ card 5       ││ [N] POUND          35/35    │
│ card 6       ││ ABILITY OVERGROW · ADAMANT  │
└──────────────┘└─────────────────────────────┘
┌──────────────────────────────────────────────┐
│ Choose a POKéMON.                 ┌────────┐ │
└───────────────────────────────────│ SHIFT  │─┘
                                    │ SUMMARY│
                                    │ CANCEL │
                                    └────────┘
```

The summary (`summaryLayout(rect)`) uses the same frame, so switching to it moves nothing: the left column (front
sprite, name, level, dex number, ball, types, status, item) sits exactly where the cards' column is, the page's
window (tab bar INFO / STATS / MOVES, the open tab in the page's paper colour and joined to it, then the page) exactly where the detail pane is, and its hint in the
message box at the prompt's place and size (`PARTY_METRICS.promptSize`). With FireRed's pictures it draws
their `backdrop` behind everything; `PartyScreen` hides the cards, pane and prompt under it. The cards' column is as tall as the pane: the pixels
six whole card heights leave over widen the first gaps by one each.

```
┌──────────────┐┌─────────────────────────────┐
│ NAME ♂   Lv7 ││ INFO │ STATS │ MOVES         │
│ No.252   (o) ││ OT/RED            ID No.00042│
│   sprite     ││ SPECIES   TREECKO            │
│              ││ ABILITY   OVERGROW  …memo    │
│ [GR] PSN PKRS││                              │
│ ITEM  NONE   ││                              │
└──────────────┘└─────────────────────────────┘
┌──────────────────────────────────────────────┐
│ ◄► PAGE   ▲▼ POKéMON   X BACK                │
└──────────────────────────────────────────────┘
```

### Rows

Every row of the cards, the detail pane and the summary has one centre line, and its texts, icons and bars are
centred on it:

- **Icons set the line.** An image's top is a whole logical pixel (with `pixelArt` on, Phaser floors an image's or
  text's x / y), and the line is the icon box's middle: `cardLayout`'s `head` is `types.y + size / 2` (6 + 4.5 on a
  tall card, 3 + 4 on a short one); the pane and the summary round each row's icon top. `placeIconOnInk`
  (`ui/outlineTexture.js`) then moves the art itself onto the box's middle, since some icons' art isn't centred in
  its image (Dragon sits high, Grass / Rock / Electric low).
- **Texts are centred on their caps' ink** with `centreTextOn` (`ui/UiText.js`), which keeps the half pixel the
  floor would drop. Marks with their own shape (♂ ♀, ★, ▲ ▼, the empty move's `-`) centre on their own ink.
- **Bars are centred on the line** too: the card's HP bar on `barRow` (the HP label sits on it), the pane's HP bar
  and IV bars, the summary's IV and EV bars. Status badges and the Pokérus pill centre their label on the badge.
- **The level has a fixed slot.** It is left-aligned where `LEVEL_SLOT_TEXT` (`'Lv100'`, `partyLayout.js`) would
  start if right-aligned to the slot's edge, so `Lv5`, `Lv50` and `Lv100` start at the same x and the type icons
  before it never move.

The e2e suite checks this through the UI gallery (`e2e/gallery.spec.js`, tagged `@align`): for each fixture
team, Pokémon, theme and layout (the battle's 384×216 at zoom 5, character's 392×292 at zoom 3), on the cards and on
each summary page, `src/dev/gallery/alignment.js` measures where every text's caps ink, every row icon's art (16 px
tall or less) and every bar (a filled rect 2–9 px tall) lands on the canvas, with Phaser's pixel rounding applied,
groups them into rows (same window, overlapping vertically), and fails a row whose centres are more than one canvas
pixel apart. The failure names the window, the row's items and their centres. The card's ★ is left out (it sits in
the corner, not on a row).

## Input

The screens take UI actions (`up` `down` `left` `right` `confirm` `cancel`, and `tabLeft` `tabRight` for the summary's pages) through `handle(action)`, which
returns true when the screen used it. The battle drives that from its `InputController` (`select()` pushes a
handler); character's pause menu calls `handle` from its own `InputManager` (keyboard, gamepad, touch, held keys). The mouse works on the
cards, the menus, the summary's tabs and the moves pane too.

`PartyScreen.openMoves(index, { views, onChange(slot, choice), onClose })` puts the `MovesPane` in the detail pane's place, with the
cards still in sight: pick a known move (or a free place), then the one to have there. `views()` gives `{ moves, choices }` as move
views and is asked again after each change; the caller changes the Pokémon in `onChange`. B goes back a step. `movesPane.snapshot`
is what is picked, kept when the screen is rebuilt for another theme or size.

`new PartyScreen(scene, { theme, input, screen, rect, generation, basePath, shade, bleed, onShowMon, cardsOnly, add })`; `onShowMon(mon)`
is called with each Pokémon the summary turns to (character plays its cry). `openSummary(index)` opens the summary straight away.

`PartyScreen.open(party, opts)`:

| opt | |
|---|---|
| `prompt` | Text in the prompt window (default `Choose a POKéMON.`). The window holds one line (`Do what with CHARMANDER?`), centred by its capitals. |
| `menu` | The action items (`[{label, value}]`), a function `(index) => items` when they depend on the Pokémon (the field moves it knows), or `null` to pick on confirm (the battle's item target). Default: `BATTLE_PARTY_MENU` (SHIFT / SUMMARY / CANCEL). `summary` and `cancel` are handled by the screen. The window grows to fit the items. |
| `swap` | The value (`'switch'`) that starts a swap: the next confirm calls `onSwap(a, b)`. |
| `canBack` | False: cancel on the cards does nothing (a forced replacement). |
| `index` | The card the cursor starts on (default: the one it was last on, or the first selectable one if that can't be picked). |
| `onPick(index, value)` | A menu item (or a confirm with `menu: null`) was chosen. |
| `onSwap(a, b)` | A swap was chosen; the host reorders and calls `setParty(party, index)`. |
| `slideMs` | How long each half of the swap's slide takes (default 260); 0 just changes the cards. `onSwap` is called at once; both cards slide off the side, take their new Pokémon while they are away, and slide back in. Input waits until they are in. |
| `onSwapMoves(index, a, b)` | Passed to the summary (`SummaryScreen.open`): the MOVES page reorders moves; `false` refuses. |
| `onClose()` | Cancel on the cards. |

`select(party, opts)` wraps `open` for the battle: a Promise of `{index, value}` or `null`.

## Battle wiring

`BattleScene._showScreen` case `party`: the switch and replace modes open with SHIFT / SUMMARY / CANCEL; SHIFT
answers the flow with the party index (an unselectable Pokémon is still explained by `_explain`). The item mode
(`Use on which POKéMON?`) picks on confirm. The summary reads the same party (`battlerToMonView`). While the
player chooses commands, the summary can reorder moves: `onSwapMoves` calls the driver's `swapMoves(partyIndex, a,
b)` (`Battle.swapMoves`; a `BattleError` refuses the swap) and the flow's party views take the new order, so FIGHT
lists it.

## Character wiring

`TeamScreen` builds a `PartyScreen` (menu, `teamMenu`: the Pokémon's field moves / EVOLVE (gameDef `evolveFromParty`) / SWITCH /
SUMMARY / CHANGE MOVES (gameDef `changeMoves`) / TAKE ITEM (when it holds one) / NICKNAME / POKéDEX (once the player has it) /
CANCEL, an egg only SWITCH / SUMMARY / CANCEL; swap on SWITCH →
`store.commit('party/SWAP')`; the summary's move swaps → `store.commit('party/SWAP_MOVES', {pid, a, b})`) inside the pause menu's sub panel (a 392×292 rect, `shade: false`, scaled by
`KIT_SCALE`), and `TeamDetail` is gone: the pause menu's `team-detail` route opens the party screen with the cursor
Pokémon's summary showing. `PauseMenu` sends every key on the `team` route to `TeamScreen.handle`, which returns
false when cancel on the cards asks to leave. There is no `InputController` there, so the sub-menu is driven by
`handle` too. The Pokédex has its own pages (`PokedexScreen`).
`__mocks__/spriteworldBattle.js` has an inert `PartyScreen` (also as `SummaryScreen` and `LearnMoveScreen`) and the party menu
constants. The adapter has its own test (`monViewAdapter.test.js`).

### Shiny

A mon view's `shiny` drives four things: the card's icon (`pokemonIcon(species, { shiny, gender, forme })`, key
`pokemon-icon-shiny-<id>`, file `pokemon/icons/shiny/<id>.png`), a ★ in the card's top-left corner (over the icon), a ★
after the gender in the detail pane, and the summary's ★ and shiny front sprite. Every ★ is `SHINY_STAR_COLOR`
(`#f8d030`, exported by `MonCard.js`). The battle fills it from `Battler.shiny` (`battlerToMonView`); character from data's
`isShiny` (`storedToMonView` → `monIsShiny`). `MonCard` picks the icon on every `setMon`, so `open`, `setParty` and a
swap all show the current state; a late-loading icon the card no longer wants (another mon, or the other shiny state)
is dropped. `battleSprites` preloads the party's shiny icons; the others load on demand (`ensureTexture`).

### Status and Pokérus

The status badge (`STATUS_BADGES` in `infoBox.js`) takes both spellings of a status: the engine's and stored
Pokémon's (data `STATUS`: `POISONED`, `BURNED`, `PARALYZED`, `FROZEN`, `SLEEP`, `TOXIC`) and the short ones (`POISON`,
`BURN`, `PARALYSIS`, `FREEZE`). Before, the engine's spellings fell through to a grey first-three-letters badge (`POI`,
`BUR`), in the battle's info boxes as well. A fainted Pokémon shows `FNT`.
With the `legendsStatus` battle feature sleep and freeze are drowsiness and frostbite (`shownStatus`), badges `DRZ` and `FRB`.

A mon view's `pokerus` (data's `pokerusState`: `'infected'` while days are left, `'cured'` once only the strain is
left, null if it never had it) draws `drawPokerusMark`: a pink `PKRS` pill (`POKERUS_MARK.color`, `0xe058b0`, the badge's
size) while infected, and a 7 px smiling face in the same pink once cured. Only the summary shows it: in the left
column after the status badge, and in the INFO page's POKéRUS row. The cards and the detail pane leave it out.

Pokérus is Gen 2+, so `Battler.view()` gives null in Gen 1. Character fills it from the stored Pokémon (`pokerusState`
in `monInfo.js`, which calls data's). The harness sets it with a `Pokerus: Infected` / `Cured` line (docs/TestHarness.md).

The UI gallery (docs/TestHarness.md#ui-gallery) shows all of this without a battle. Its teams (`src/dev/gallery/fixtures.js`):
- `sizes`: small and large Pokémon, two each of male, female and genderless (Diglett, shiny Wailord, Magnemite, Steelix,
  shiny Natu, Rayquaza).
- `moves`: four moves with the PP colours (Gardevoir at 0, 2, 9 and full PP, holding Leftovers) and a level-1 Tyranitar
  with three moves.
- `status`: statuses and Pokérus (an infected Treecko with no status, Pikachu PAR + infected, Zigzagoon PSN + cured,
  Wingull BRN, Spheal SLP + cured, a fainted Slakoth).

## Steps

All done (2026-12-04).

1. Engine: `Battler.view()` additions; tests.
2. `unitFrame.js` drawing, used by `BattleInfo` (no visual change).
3. `monView.js`, `partyLayout.js`, `textureLoader.js` with tests.
4. `MonCard`, `MonDetailPane`, `SummaryScreen`, `PartyScreen` with fake-scene tests.
5. `BattleScene` wiring, harness, exports; remove `PartyMenu`.
6. character: adapter, `TeamScreen` on `PartyScreen`, route `team-detail`, mock, tests, build.
7. Docs (UI.md, Scene.md, character MenuThemes.md).
