# Shared party UI (battle-pr ↔ character)

The battle's party screen and character's pause-menu party screen are the same widgets, built from the UI kit
(docs/UI.md) and exported from `@spriteworld/battle`. They follow the Window Theme option (light / dark) in both
places ([character MenuThemes.md](../../character/docs/MenuThemes.md)). The battle's unit frames (`BattleInfo`) and the party cards draw their HP bar, EXP bar and status badge with
the same code.

## Pieces

| File | What |
|---|---|
| `src/scenes/party/monView.js` | Pure. The **mon view** shape the widgets read, `battlerToMonView` (an engine battler view → mon view), `natureEffect`, `statRows`, `ivMax`. |
| `src/scenes/party/partyLayout.js` | Pure. Where everything goes for a rect: the card column, the detail pane, the prompt window, the sub-menu, the summary pages. |
| `src/scenes/battle/unitFrame.js` | The unit-frame drawing shared by `BattleInfo` and `MonCard`: `drawHpBar`, `drawExpBar`, `drawStatusBadge` (returns the badge with its `width`), `drawPokerusMark` (the PKRS pill or the cured face; `POKERUS_MARK`). |
| `src/scenes/party/MonCard.js` | One party card: a unit frame (info window, name, gender, level, HP bar and numbers, status badge) with the Pokémon's icon, aimed at `ICON_ART_SCALE` (1.35×) its box (`cardLayout`'s `icon.art`; the 68×56 icons' clear margins absorb it) but drawn at a whole number of canvas pixels per icon pixel (`iconScale`: the nearest to that size that fits the card's height, at least 1; the card reads the camera zoom times its containers' scale), so the pixel art stays even (2× in the battle at 1920×1080, 1× in character's pause menu), and its shiny icon (`pokemon/icons/shiny/<id>.png`) plus a ★ in the card's top-left corner when `shiny`. No Pokérus mark (only the summary shows it). |
| `src/scenes/party/MonDetailPane.js` | The detail pane: name, gender (★ when shiny), level, types, item, HP, stats (value, nature ▲▼, IV bar), moves with PP, ability and nature. |
| `src/scenes/party/SummaryScreen.js` | The summary: MOVES / STATS / INFO pages for one Pokémon; ◄► change page, ▲▼ change Pokémon. |
| `src/scenes/party/PartyScreen.js` | The party screen: the six cards in a column, the detail pane, the prompt, the action sub-menu (SHIFT / SUMMARY / CANCEL in battle, SWITCH / SUMMARY / CANCEL in the pause menu), swapping and the summary. |
| `src/scenes/party/textureLoader.js` | `ensureTexture(scene, {key, path}, done)`: a texture now or after a lazy load (party icons and front sprites that the scene has not loaded). |

`PartyMenu` (the old 2×3 battle grid) is gone; `BattleScene.party` is a `PartyScreen`.

## The mon view

Plain data; both projects build it. Missing optional fields hide their row.

```js
{
  name: 'TREECKO', species: 252, level: 7, gender: 'MALE' | 'FEMALE' | null, shiny: false,
  hp: 20, maxHp: 24, status: 'POISON' | null, types: ['GRASS'],
  exp, expLevel, expNext,                       // optional: the EXP bar and STATS' EXP rows (expNext = expLevel, or null, at the cap: NEXT LV. 0)
  stats: { attack, defense, spAttack, spDefense, speed },   // optional (Gen 1 may give `special`)
  ivs: { hp, attack, defense, spAttack, spDefense, speed }, // optional; ivMax 15 (Gen 1/2) or 31
  nature: 'ADAMANT' | null, ability: 'OVERGROW' | null, item: 'ORAN BERRY' | null,   // display text
  moves: [{ name: 'POUND', type: 'NORMAL', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
  selectable: true,                              // battle only: false dims the card (fainted / in battle)
  pokerus: 'infected' | 'cured' | null,
  speciesName: 'TREECKO',                        // optional: the summary's SPECIES row
  otId: '00042', ball: 'POKé BALL',              // optional: the INFO page's ID No. and BALL (otIdText, itemText)
  info: [{ label: 'HEIGHT', value: '0.5 m' }],   // optional: extra INFO page rows after the standard ones
}
```

Both projects fill the same fields from the same stored Pokémon, so the summary shows the same rows in the battle and
in the pause menu. The INFO page lists SPECIES, TYPE, NATURE, ABILITY, ITEM, POKéRUS, ID No. and BALL, each when its
field is set. The STATS page lists the stats, IVs and EXP. At the level cap the EXP rows still show, with NEXT LV. 0.

- **battle-pr**: `battlerToMonView(view, generation)` maps a `Battle.getState()` party entry. `Battler.view()`
  now carries `stats`, `ivs`, `nature`, `ability`, `item`, `pokerus` (data's `pokerusState` of `spec.pokerus`;
  null in Gen 1), `otId` and `ball` (the stored Pokémon's `tid`, or `ot.tid`, and `ball`; null without), and its moves carry `category`, `power` and `accuracy`. The goldens only print `name L hp/maxHp` for `switch:in`, so they are unchanged.
- **character**: `src/objects/menus/monViewAdapter.js` maps a stored Pokémon (data `StoredMon`) with the world's
  generation (`monStats`, `movePp`, `abilityName` …).

## Layout

Everything is laid out from a rect (`partyLayout(rect)`), so the same screen fits the battle's 384×216 screen (or
a bigger FOV screen) and character's menu (a 400×300 rect drawn at scale 2 in its 800×600 menu space):

```
┌──────────────┐┌─────────────────────────────┐
│ card 1 (sel) ││ NAME ♂        Lv7  [GR]     │
│ card 2       ││ HP ▬▬▬▬▬▬▬▬     20/24       │
│ card 3       ││ ATTACK   14 ▲ ▮▮▮▮▮▯ 28     │
│ card 4       ││ …                            │
│ card 5       ││ MOVES  POUND  [N]  35/35    │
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
sprite, name, level, types, status, item) sits exactly where the cards' column is, the page's window (tab bar
MOVES / STATS / INFO, then the page) exactly where the detail pane is, and its hint (`◄► PAGE   ▲▼ POKéMON`) in the
message box at the prompt's place and size (`PARTY_METRICS.promptSize`). It has no backdrop of its own, like the
list; `PartyScreen` hides the cards, pane and prompt under it. The cards' column is as tall as the pane: the pixels
six whole card heights leave over widen the first gaps by one each.

```
┌──────────────┐┌─────────────────────────────┐
│ NAME ♂   Lv7 ││ MOVES │ STATS │ INFO         │
│              ││ [GR] POUND          PP 35/35 │
│   sprite     ││ [PH] POWER 40       ACC 100  │
│              ││ …                            │
│ [GR] PSN PKRS││                              │
│ ITEM  NONE   ││                              │
└──────────────┘└─────────────────────────────┘
┌──────────────────────────────────────────────┐
│ ◄► PAGE   ▲▼ POKéMON                         │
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
  and IV bars, the summary's IV bars. Status badges and the Pokérus pill centre their label on the badge.
- **The level has a fixed slot.** It is left-aligned where `LEVEL_SLOT_TEXT` (`'Lv100'`, `partyLayout.js`) would
  start if right-aligned to the slot's edge, so `Lv5`, `Lv50` and `Lv100` start at the same x and the type icons
  before it never move.

The e2e suite checks this through the UI gallery (`e2e/gallery.spec.js`, tagged `@align`): for each fixture
team, Pokémon, theme and layout (the battle's 384×216 at zoom 5, character's 400×300 at zoom 3), on the cards and on
each summary page, `src/dev/gallery/alignment.js` measures where every text's caps ink, every row icon's art (16 px
tall or less) and every bar (a filled rect 2–9 px tall) lands on the canvas, with Phaser's pixel rounding applied,
groups them into rows (same window, overlapping vertically), and fails a row whose centres are more than one canvas
pixel apart. The failure names the window, the row's items and their centres. The card's ★ is left out (it sits in
the corner, not on a row).

## Input

The screens take UI actions (`up` `down` `left` `right` `confirm` `cancel`) through `handle(action)`, which
returns true when the screen used it. The battle drives that from its `InputController` (`select()` pushes a
handler); character's pause menu calls `handle` from its own `InputManager` (keyboard, gamepad, touch, held keys).

`PartyScreen.open(party, opts)`:

| opt | |
|---|---|
| `prompt` | Text in the prompt window. The window holds one line (`Do what with CHARMANDER?`), centred by its capitals. |
| `menu` | The action items (`[{label, value}]`), or `null` to pick on confirm (the battle's item target). `summary` and `cancel` are handled by the screen. |
| `swap` | The value (`'switch'`) that starts a swap: the next confirm calls `onSwap(a, b)`. |
| `canBack` | False: cancel on the cards does nothing (a forced replacement). |
| `index` | The card the cursor starts on (default: the first selectable one). |
| `onPick(index, value)` | A menu item (or a confirm with `menu: null`) was chosen. |
| `onSwap(a, b)` | A swap was chosen; the host reorders and calls `setParty(party, index)`. |
| `onClose()` | Cancel on the cards. |

`select(party, opts)` wraps `open` for the battle: a Promise of `{index, value}` or `null`.

## Battle wiring

`BattleScene._showScreen` case `party`: the switch and replace modes open with SHIFT / SUMMARY / CANCEL; SHIFT
answers the flow with the party index (an unselectable Pokémon is still explained by `_explain`). The item mode
(`Use on which POKéMON?`) picks on confirm. The summary reads the same party (`battlerToMonView`).

## Character wiring

`TeamScreen` builds a `PartyScreen` (menu SWITCH / SUMMARY / CANCEL, swap on SWITCH →
`store.commit('party/SWAP')`) inside the pause menu's sub panel (a 392×292 rect, `shade: false`, scaled by
`KIT_SCALE`), and `TeamDetail` is gone: the pause menu's `team-detail` route opens the party screen with the cursor
Pokémon's summary showing. `PauseMenu` sends every key on the `team` route to `TeamScreen.handle`, which returns
false when cancel on the cards asks to leave. There is no `InputController` there, so the sub-menu is driven by
`handle` too. The Pokédex keeps `MonDetail` (species pages: STATS / INFO / EVOLUTIONS).
`__mocks__/spriteworldBattle.js` gains an inert `PartyScreen` (also as `SummaryScreen`) and the party menu
constants. The adapter has its own test (`monViewAdapter.test.js`).

### Shiny

A mon view's `shiny` drives four things: the card's icon (`pokemonIcon(species, { shiny })`, key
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

A mon view's `pokerus` (data's `pokerusState`: `'infected'` while days are left, `'cured'` once only the strain is
left, null if it never had it) draws `drawPokerusMark`: a pink `PKRS` pill (`POKERUS_MARK.color`, `0xe058b0`, the badge's
size) while infected, and a 7 px smiling face in the same pink once cured. Only the summary shows it: in the left
column after the status badge, and in the INFO page's POKéRUS row. The cards and the detail pane leave it out.

Pokérus is Gen 2+, so `Battler.view()` gives null in Gen 1. Character fills it from the stored Pokémon (`pokerusState`
in `monInfo.js`, which calls data's). The harness sets it with a `Pokerus: Infected` / `Cured` line (docs/TestHarness.md).

Screenshots (character `npm run shots:ui`, dark theme, UI scale 1):
[party](../../character/docs/screenshots/ui/1920x1080/dark/scale-1/06-team.png) ·
[sub-menu](../../character/docs/screenshots/ui/1920x1080/dark/scale-1/07-team-submenu.png) ·
[MOVES](../../character/docs/screenshots/ui/1920x1080/dark/scale-1/08-team-summary-moves.png) ·
[STATS](../../character/docs/screenshots/ui/1920x1080/dark/scale-1/08-team-summary-stats.png) ·
[INFO](../../character/docs/screenshots/ui/1920x1080/dark/scale-1/08-team-summary-info.png);
the battle's: [battle-party](../../character/docs/screenshots/ui/1920x1080/dark/battle/04-battle-party.png).
battle-pr's `shiny-gen3` preset: [party with shiny icons](screenshots/party-shiny.png) (shiny Treecko and Mudkip, a plain
Torchic; the pane's ★ on the highlighted Mudkip).
The rest come from the UI gallery (`npm run shots`, `shots/party.shots.js`; the fixture teams are in
`src/dev/gallery/fixtures.js`; each has a `-dark` twin; docs/Testing.md#screenshots).
Small and large Pokémon, with two each of male, female and genderless (team `sizes`:
Diglett ♂, shiny Wailord ♀, Magnemite, Steelix ♂, shiny Natu ♀, Rayquaza): the list with
[Diglett](screenshots/party-sizes-small.png) · [Rayquaza](screenshots/party-sizes-large.png) ·
[shiny Wailord](screenshots/party-sizes-shiny.png) highlighted
([dark](screenshots/party-sizes-small-dark.png), [dark](screenshots/party-sizes-large-dark.png),
[dark](screenshots/party-sizes-shiny-dark.png)); the summary of
[Diglett](screenshots/summary-small.png) · [Rayquaza](screenshots/summary-large.png) ·
[shiny Wailord](screenshots/summary-large-shiny.png) · [shiny Natu](screenshots/summary-small-shiny.png)
([dark](screenshots/summary-small-dark.png), [dark](screenshots/summary-large-dark.png),
[dark](screenshots/summary-large-shiny-dark.png), [dark](screenshots/summary-small-shiny-dark.png)).
Four moves with the PP colours (team `moves`: Gardevoir at 0, 2, 9 and full PP, holding Leftovers; a level-1
Tyranitar with three moves): the [list](screenshots/party-moves.png) ([dark](screenshots/party-moves-dark.png)) and
the summary's [MOVES](screenshots/summary-moves-page.png) · [STATS](screenshots/summary-stats-page.png) ·
[INFO](screenshots/summary-info-page.png) pages ([dark](screenshots/summary-moves-page-dark.png),
[dark](screenshots/summary-stats-page-dark.png), [dark](screenshots/summary-info-page-dark.png)). In character's
400×300 party rect: [list](screenshots/party-character.png) · [summary](screenshots/summary-character.png)
([dark](screenshots/party-character-dark.png), [dark](screenshots/summary-character-dark.png)).
A preview of the cards with front battle sprites in place of the icons (the test swaps the textures; the game still
uses icons): [sprite fits the card](screenshots/party-front-sprites.png) ([dark](screenshots/party-front-sprites-dark.png)),
[1.25× the card height](screenshots/party-front-sprites-big.png) ([dark](screenshots/party-front-sprites-big-dark.png)).
Statuses and Pokérus (team `status`: an infected Treecko with no status, Pikachu PAR + infected,
Zigzagoon PSN + cured, Wingull BRN, Spheal SLP + cured, a fainted Slakoth): the list (status badges only) with
[Pikachu](screenshots/party-status-infected.png) · [Zigzagoon](screenshots/party-status-cured.png) highlighted
([dark](screenshots/party-status-infected-dark.png), [dark](screenshots/party-status-cured-dark.png)); the summary of
[Pikachu](screenshots/summary-status-infected.png) · [Zigzagoon](screenshots/summary-status-cured.png)
([dark](screenshots/summary-status-infected-dark.png), [dark](screenshots/summary-status-cured-dark.png)).
Every theme and scale is in character's `docs/screenshots/ui/index.html`.

## Steps

All done (2026-12-04).

1. Engine: `Battler.view()` additions; tests.
2. `unitFrame.js` drawing, used by `BattleInfo` (no visual change).
3. `monView.js`, `partyLayout.js`, `textureLoader.js` with tests.
4. `MonCard`, `MonDetailPane`, `SummaryScreen`, `PartyScreen` with fake-scene tests.
5. `BattleScene` wiring, harness, exports; remove `PartyMenu`.
6. character: adapter, `TeamScreen` on `PartyScreen`, route `team-detail`, mock, tests, build.
7. Docs (UI.md, Scene.md, character MenuThemes.md) and screenshots (battle-pr e2e shots, character `shots:ui`).
