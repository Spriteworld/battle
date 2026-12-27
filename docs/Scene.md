# BattleScene

The Phaser side of the battle engine (`src/scenes/`). `BattleScene` owns a headless engine `Battle`, plays its events as
presentation steps (text, HP bars, sprites, sounds) and turns each request into menus. The look follows PokeRogue's
battle UI (ideas only: PokeRogue is AGPL, so no code or art is copied). Everything is built from small reusable
pieces (`Window`, `Menu`, `MessageBox`, themes, `InputController`), so a consumer can build its own screens from them.

## Launching

```js
import { BattleScene, SCENE_KEY } from '@spriteworld/battle'; // SCENE_KEY = 'BattleScene'
// game config: scene: [..., BattleScene]   (or game.scene.add(SCENE_KEY, BattleScene, false))

this.scene.start(SCENE_KEY, {
  battle: config,                     // a BattleConfig (Integration.md), or a driver {start, submit, getState}
  assets: { basePath: '/', background: 'field' },
  theme: 'light',                     // a theme key ('dark', 'light'), 'auto' (per generation), a theme object; omitted = 'dark'
  speed: 1,                           // animation, tween and text speed multiplier
  textDelay: 900,                     // ms a battle message stays before moving on (null = wait for a key)
  damageNumbers: true,                // splash the HP lost and gained on the Pokémon (false = off)
  playerName: null,                   // a name to lead the player's ball tray, as the enemy trainer's leads theirs
                                      // (the Showdown viewer passes the followed player's); null = none
  music: { battle: 'battle-trainer', won: 'battle-trainer-won' }, // or false; omitted = by battle type
  volume: { music: 0.6, sfx: 1 },     // omitted = the game registry's `volume`, followed live
  fov: 0,                             // field of view 0–10 (character's option): 0 = the 384×216 screen
  onComplete: (result) => {},         // the BattleResult (Integration.md)
});
```

- **End:** once the engine's request is `end` (or there is none), the scene sets `status.phase = 'ended'`, emits
  `game.events` `'battle-complete'` with the `BattleResult` and calls `onComplete(result)`. A won raid still asks for the
  raid catch after `battle:end`, so the scene waits for the `end` request rather than the event.
- **Music:** `musicFor` picks `battle-wild`, `battle-trainer`, or `battle-trainer-gymleader` (a trainer class containing
  leader, champion or elite), with the victory jingles `battle-wild-won`, `battle-trainer-won` and `battle-won`; `music` overrides it, `false` turns it off.
- **Trainer:** in a trainer battle with `enemy.sprite`, the trainer stands on the enemy base during the intro and
  slides off right before the first enemy send-out; at the end (`trainer:return`) the enemy boxes hide and they slide
  back in for their defeat or victory line (`enemy.text`). For a mid-battle line (`trainer:return` with `mid`) the enemy
  boxes hide, the enemy's Pokémon fade out while the trainer slides in, and on `trainer:leave` the trainer slides off and
  they fade back. A sprite the loader can't find is skipped (the lines are still shown).
- **Shiny:** a shiny Pokémon (`BattlerView.shiny`, data `isShiny` from personality and OT IDs) sparkles as it comes
  out, by ball or by sliding in.
- **Wild send-outs together:** consecutive wild `switch:in` events (a horde's five, a wild double's two) play as one
  step: their boxes take their places, then the Pokémon slide in side by side (`BattleScene._sendOutTogether`).
  Trainers' and the player's Pokémon still come out one at a time.
- **Safari Zone:** the player stands where their Pokémon would, `SafariBox` ("SAFARI BALLS / Left: 30") takes the place of
  its info box, and the command menu reads BALL, BAIT, ROCK, RUN.
- **Status** (for tests and tools): `scene.status = { phase, screen, result, error }`. `phase` is `loading`, `playing`
  (events running), `input` (a menu is up; `screen` is its CommandFlow screen kind: `command`, `fight`, `target`,
  `bag`, `ballTarget`, `party`, `ppMove`, `learnMove`, `confirm`, `catch`, `safari`), `ended` or `error` (the error text is in
  `error`, and logged with `console.error`; nothing is drawn).
- **Font:** text uses the theme's `font.family` (`Gen3` in the built-in themes). The page must load it with
  `@font-face` (`font/gen3.woff2`); the scene waits for `document.fonts.load` before drawing.

### Volume

`volume` is `{ music, sfx }`, each 0–1 (`resolveVolume` clamps it and accepts numeric strings). Defaults:
`DEFAULT_VOLUME = { music: 0.6, sfx: 1 }`.

- **Launch data** `volume` fixes it for that battle.
- **Otherwise** the scene reads the game registry key `VOLUME_KEY` (`'volume'`) and follows `changedata-volume`, so a
  settings menu only needs `game.registry.set(VOLUME_KEY, { music, sfx })` and the running battle (and EvolutionScene)
  changes at once.
- `scene.setVolume({ music?, sfx? })` changes it directly (the playing music too). An `sfx` of 0 skips sound effects.

**Speed.** Launch data's `speed` (default 1) is built into every widget's timings. `scene.setSpeed(n)` changes it
mid-battle: it sets the scene clock's and tween manager's `timeScale` to `n / speed`, so text typing out and tweens under
way speed up or slow down at once. `scene.currentSpeed` reads it back. A restart (the next launch) resets the scale.

**Pause.** `scene.setPaused(true)` holds the battle where it is: Phaser's scene pause stops the scene's clock, tweens
and input, so a message typing out, an animation or a wait goes on from the same point after `setPaused(false)`. The
scene keeps drawing. It pauses the game's sound with it, and gives the sound back if the scene shuts down while paused
(a restart starts unpaused). `scene.paused` reads it back. The Showdown replay page's Pause button uses it.

## Assets under `basePath`

| Folder | Used for |
|---|---|
| `battlescene/<bg>_bg.png`, `<bg>_base1.png` | the arena (`assets.background`, default `field`) |
| `pokemon/front/<id>.png`, `pokemon/back/<id>.png` (+ `shiny/`) | battle sprites. A shiny with no shiny sprite shows the plain one, and a Pokémon with no back sprite (the Gen 9 ones, #906 on) shows its front (`BattleFieldView.textureFor`). A female of a species with female art uses `female/` below the folder (`front/female/<id>.png`, `back/shiny/female/<id>.png` …; `FEMALE_SPRITES` in `femaleSprites.js` lists them, checked against the folders by its test) |
| `pokemon/icons/<id>.png` (+ `shiny/`) | party icons for the player side; a shiny Pokémon gets `icons/shiny/<id>.png`, a female with a female icon `icons/female/<id>.png` (`pokemonIcon(id, { shiny, gender })`) |
| `enemy.sprite` (a path or URL) | the enemy trainer's front sprite: `characters/trainer/<name>.png` (`trainerSpritePath(name)`), as character passes it |
| `player.sprite` (a path or URL) | Safari Zone battles only: the player's back sprite, `characters/trainer/back/<name>.png` (`playerSpritePath(name)`: `red`, `leaf`, `brendan`, `may`), a strip of 64×64 frames, idle and throwing |
| `battlescene/effects/safari_{bait,rock}.png`, `items/balls/safari.png` | Safari Zone battles only: what the player throws |
| `battlescene/effects/ghost.png` | ghost battles only: the unidentified ghost |
| `items/balls/<name>.png` | `poke_ball` → `poke.png`; the four common balls plus every ball in the player bags |
| `ui/types/<type>.png`, `ui/categories/<cat>.png` | the fight menu's move info |
| `ui/windows/*.png` | window skins a theme names (`light`'s Emerald frame, a `windowSkin`) |
| `battlescene/effects/*` | PokeRogue's stat change pattern, Terastallize graphic, Tera pattern and sparkles (`EFFECTS`; see [PokeRogue effects](#pokerogue-effects)) |
| `cries/<species>.ogg` | both parties' cries (`src/scenes/audio/cry.js`, Gen 1–9; see [Cries](#cries)) |
| `se/*.wav` | sound effects (`SOUND_FILES`) |
| `bgm/<key>.ogg` | battle music and jingles |
| `font/gen3.woff2` | loaded by the page, not the scene |

This repo's `public/` links these folders from its `worlds/_base` submodule (world-base, which character serves too) (`battlescene`, `pokemon`, `items`, `ui`, `characters`,
`font`, `bgm`, `cries`, and `se` → `soundfx`), at the same paths character serves them. So a config from character loads the same
files on the dev page and in the harness, and character's own asset root works as `basePath`. `characters/` holds the trainer
battle sprites (`characters/trainer/`) and the overworld sprites. `scenes/battle/publicAssets.test.js` checks that the links
resolve and that every file the scene asks for is there: every Gen 1–3 Pokémon's sprites and icons (plain and shiny), every Gen 1–3 ball, the
type and category icons, `BACKGROUNDS`, the PokeRogue effects, sounds, music and the harness presets' trainer sprites. Files character doesn't
have yet are listed in its `KNOWN_MISSING` (empty at present).

## Cries

A Pokémon cries when it is sent out (a wild one when it appears) and when it faints, and the summary cries for each Pokémon
it turns to (`PartyScreen`'s `onShowMon`). `cryModeFor` picks the `weak` cry with a status condition or HP at half or less;
Pokémon sent out together cry one after the other, all but the last cut short; an unidentified ghost is silent. The music
drops to a third under a cry. `CRY_MODES` has pokefirered's pitches. `EvolutionScene` cries before and after.

`playCry(scene, species, { mode, volume, pan, basePath, onStart })` is exported for the host game: it loads the cry when it
isn't there yet, and `onStart(ms)` is where the host turns its own music down.

## Layout

A 384×216 logical screen (`SCREEN_WIDTH`, `SCREEN_HEIGHT`) at FOV 0: PokeRogue's 320×180 zoomed out by 1.2, so the
field shows more round the battlers. `fitScreen`/`applyScreen` zoom the camera to the canvas (2.5× at 960×540, 5× at
1920×1080). Sprites are drawn at scale 1; the field positions are PokeRogue's scaled by 384/320. Text renders at
`TEXT_RESOLUTION` (6) and scales down, so it stays sharp. The bottom 48 px hold the message box across the whole width,
with the command menu (2×2, `COMMAND_WIDTH` 118) or the fight menu (moves 2×2 plus the 80 px move info pane) over its
right side.
`battle/layout.js` places sprites and info boxes for every format: single, double, triple, horde, boss, raid and
sextuple. Info boxes come in `full` (the player's single, with HP numbers and EXP), `compact`, `mini` and `boss`
(segment bars) variants. `infoVariant(n, side)` picks one per side: the enemy's go full → compact → mini at 1–2, 3,
4+; the player's go smaller sooner (full for 1, compact for 2, like PokeRogue's mini doubles box, then mini), since
they stack up from the bottom windows and must stay under the enemy's Pokémon. With 4+ on the player's side the boxes
fill two columns (slot order, column by column) and the player's line steps left and narrows to clear them; a 6v6
enemy's boxes are a 2×3 grid too, slot 0 top left. The box of the Pokémon choosing a command (or being targeted)
bobs and fills with the theme's `infoSelected` colour.

**FOV.** Launch data `fov` (0–10, `FOV_MIN` … `FOV_MAX`, like character's overworld option; default 0) sets the
logical screen's size: `screenSize(canvasW, canvasH, fov)` grows 384×216 (keeping 16:9)
by up to `MAX_FOV_GROWTH` (1.6), as far as the canvas still draws it at `MIN_FOV_ZOOM` (3) or more. Steps are even in
log size. So at 1920×1080, FOV 10 is a 614×346 screen at zoom 3.1, while a 960×540 canvas stays 384×216 at every step.
`battleLayout(format, slots, screen, { trainer })` then keeps the info boxes, the bottom windows, text and sprite sizes, and spreads
the field: the lines of Pokémon widen by the growth k, the gap between the two lines and the bases' width by √k, and
a crowded side's shrunken sprites get √k of their size back (never past 1). The background is scaled to cover the
screen, and the party screen keeps its 384×216 panel centred over a full-screen shade. A canvas resize only re-zooms.

`scene.setFov(fov)` changes it mid-battle. On a menu or a message it applies at once. While an animation step plays
(an attack, an HP bar, a send-out), it waits for that step to finish, so no tween is cut short, and the last value
wins. Applying it builds a new layout and moves everything to it: the arena, the sprites (a fainted or recalled
one keeps its own scale), the info boxes (still compacted, still bobbing), the message box, every menu and the party
panel.

**Feet.** A layout spot is where the Pokémon's feet go. Sprites are square frames with the Pokémon centred, so the
empty space under the feet differs per species; `BattleFieldView.feetOf(key)` reads each texture's pixels once and
`footOrigin` (`battle/spriteFeet.js`) returns the origin just under its lowest opaque row, so every sprite stands on
its base. The enemy's base is PokeRogue's; the player's sits higher so its Pokémon's feet show above the message box.

**Ability bar.** An `ability:show` slides PokeRogue's ability bar in from the side's screen edge (`AbilityBar`,
`layout.abilityBars`): the enemy's in the top-right corner, the player's on the left above the message box, both clear
of the info boxes in every format and FOV. It names the Pokémon and the ability, tags a PokeRogue passive PASSIVE
([screenshot](screenshots/ability-bar-passive.png), [dark theme](screenshots/ability-bar-passive-dark.png)), and slides back out a moment later while the text goes on.

**Closing gaps.** In a multi-battle (2+ a side), when a battler faints, flees or is caught and nobody replaces it,
`compactInfos(layout, active)` gives the remaining boxes new spots with no gap: the enemy's column keeps its top rows,
the player's its bottom rows. The scene calls `_reflowInfos()` after a faint, flee, catch or shift and before a
send-out, and each box slides there with `BattleInfo.moveTo(spot)`. A recall doesn't reflow, since its replacement
takes the same spot.

Screenshots of each layout at its first command screen (`light` theme; 1920×1080 canvas, FOV 0):
[single](screenshots/single.png), [double](screenshots/double.png), [triple](screenshots/triple.png),
[horde](screenshots/horde.png), [boss](screenshots/boss.png), [raid](screenshots/raid.png),
[sextuple](screenshots/sextuple.png). Mid-fight, after one or two Pokémon a side have fainted and the boxes have closed
up: [double](screenshots/double-midfight.png), [triple](screenshots/triple-midfight.png),
[horde](screenshots/horde-midfight.png), [boss](screenshots/boss-midfight.png), [raid](screenshots/raid-midfight.png),
[sextuple](screenshots/sextuple-midfight.png). At FOV 10: [single](screenshots/single-fov10.png),
[triple](screenshots/triple-fov10.png), [sextuple](screenshots/sextuple-fov10.png).

The same in the `dark` theme: [single](screenshots/single-dark.png), [double](screenshots/double-dark.png), [triple](screenshots/triple-dark.png), [horde](screenshots/horde-dark.png), [boss](screenshots/boss-dark.png), [raid](screenshots/raid-dark.png), [sextuple](screenshots/sextuple-dark.png); mid-fight: [double](screenshots/double-midfight-dark.png), [triple](screenshots/triple-midfight-dark.png), [horde](screenshots/horde-midfight-dark.png), [boss](screenshots/boss-midfight-dark.png), [raid](screenshots/raid-midfight-dark.png), [sextuple](screenshots/sextuple-midfight-dark.png); FOV 10: [single](screenshots/single-fov10-dark.png), [triple](screenshots/triple-fov10-dark.png), [sextuple](screenshots/sextuple-fov10-dark.png).

## PokeRogue effects

Stat changes and Terastallization use PokeRogue's animations and art (pagefaultgames/pokerogue, AGPL-3.0), redrawn in
Phaser 3 (`src/scenes/battle/pokerogueFx.js`, `teraPipeline.js`; the files are in world-base's `battlescene/effects/`).
A PokeRogue field pixel is one sprite texture pixel here, and `speed` scales every time.

- **Stat change** (`stat` step, `BattleFieldView.statChange`; `stat-stage-change-phase.ts`): a tile sprite of
  `battle_stats.png` (red `atk` frame for a rise, blue `spd` for a drop), masked to the Pokémon's sprite, fades in to
  0.8375 over 250 ms, scrolls 160 px (up for a rise, down for a drop) over 1500 ms and fades out over 250 ms, with
  `stat_up` / `stat_down`. The mask needs WebGL: on the canvas renderer the sprite flashes instead (blue up, red down).
- **Terastallize** (`tera` step from `tera:activate`, `BattleFieldView.terastallize`; `common-terastallize.json`):
  19 frames of 50 ms. The `terastallize.png` graphic bursts over the Pokémon, 20 px above its middle (zoom and
  opacity per frame: `TERASTALLIZE_FRAMES`). The Pokémon brightens for frames 10–15 and is white for 16–18. Then the
  info box refreshes to the new type.
- **Tera look** (`BattleFieldView.setTera`; `place` applies it from the battler's `teraType`, so it lasts through
  switching): PokeRogue's Tera shader as a post-FX pipeline (`TeraFx`). It moves the sprite's hue toward the type's
  colour (`TERA_RGB` in `teraTypes.js`, PokeRogue's `getTypeRgb`; Stellar is white) and overlays the rainbow-cycling `tera.png`
  pattern. WebGL only. Every 400 ms each shown Terastallized sprite may sparkle: a random pixel, and if it is opaque,
  the `tera_sparkle` animation (13 frames at 18 fps) plays there. The timer stops once no sprite is Terastallized.

## Damage numbers

When a Pokémon on the field loses or gains HP, the amount pops up on it, hangs for a moment and floats off as it fades.
The HP bar moves at the same time (`DamageNumbers`, `src/scenes/battle/DamageNumbers.js`).

- **Which numbers:** every `damage` and `heal` event on a Pokémon on the field, and a hit on a Substitute
  (`substitute:damage`, the doll's HP lost). A change of 0 HP shows nothing, and neither does a heal on a Pokémon in
  the party (bag medicine used on the bench).
- **Styles** (`damageNumberLook`; the step's `style`):
  - `attack`: damage whose cause is an attack landing (`move`, `futureSight`; `eventSteps.ATTACK_DAMAGE_CAUSES`) and
    a Substitute hit. White with a dark outline; a critical hit is bigger and red, a super-effective hit orange and a
    not-very-effective hit grey. The crit and effectiveness come from the `move:hit` before the damage: the scene keeps
    the last hit on each battler.
  - `plain`: any other damage (recoil, poison, burn, weather, confusion, Leech Seed …). White and a little smaller.
  - `heal`: green with a +, the size of `plain`.

  The colours are the same in every theme (`DAMAGE_NUMBER_COLORS`), since the number sits on the arena and not in a
  window.
- **Multi-hit moves:** each hit gets its own number. Numbers still showing on the same Pokémon fan out
  (`damageNumberSpot`) instead of stacking.
- **Steps:** the event becomes a `damageNumber` step (`battlerIndex, amount, style`) before its `hp` step. That step
  doesn't wait, so the number and the HP bar move together. `speed` scales the animation. A FOV change clears the numbers still showing.
- **Depth 52:** over the sprites and info boxes (50), under the ability bar (55), the message box and the menus.
- **Off:** launch data `damageNumbers: false`.

## Field indicators

What is going on in the battle shows on the field, not just in the text:

- **Ball trays** (`SideHud`, `layout.huds`). Each side has a row of Poké Balls, one per party slot up to six: red
  fine, amber statused, grey fainted (or caught), an outline for an empty slot. Hover one for the Pokémon's name and
  level (and HP and status on the player's side; `???` for an enemy that hasn't been out). A side's `teamSize` in the
  driver's state (the Showdown replay page's, from `|teamsize|`) fills the tray past the known party with fine balls
  whose tooltip is `???`. The player's row runs
  left from above their info boxes. In a trainer battle the enemy's tray starts with the trainer's name (the enemy
  side's `name`, `TRAINER` without one) and its row sits above the enemy's info boxes, which start lower to make room
  (`battleLayout`'s `trainer` option). A wild Pokémon has no tray, and its side's chips sit under its boxes.
- **Condition chips** follow each tray: Light Screen, Reflect, Safeguard and Mist with their turns left, Spikes with
  its layers, a pending Wish or Future Sight on that side's positions.
- **Pills** beside each info box: `TERA` for a Terastallized Pokémon (filled with its Tera type's colour, PokeRogue's
  `TERA_RGB`; the tooltip names the type), volatiles (Leech Seed `SEED`, `CONF`, `CURSE`, `PERISH 2` …), then stat
  stages (`ATK+2`, `SPE-1`), each with a tooltip. The labels and tooltips come from `indicators.infoPills(battler,
  generation)`.
- **Type icons** on each info box's name row; they follow a Transform, a type change or Terastallization (the Tera
  type alone; Stellar keeps the Pokémon's own). Each has a white outline
  (`outlinedTexture`, see UI.md), so the Dark, Ghost and Poison icons still read on the dark theme.
- **HP and gender tooltips.** Hovering the player's info box HP bar shows the HP in numbers (`HP 13/24 (54%)`,
  `infoBox.hpTooltip`; useful on boxes too small for HP text). An enemy's HP is never shown as numbers, as in the
  games. Hovering the ♂ / ♀ mark shows `Male` / `Female`
  (`genderMark(...).label`).
- **Weather.** A tint over the field, its particles and a chip at the top right with the turns left (`WeatherView`).
  Every battle weather has a look (`fieldFx.js` `WEATHER_FX`) and a chip label (`indicators.js` `WEATHER_NAMES`),
  the later ones too: fog, snow, extremely harsh sunlight, heavy rain and strong winds (strong winds has no tint).
- **Screens and hazards on the field** (`SideEffectsView`): Light Screen (gold) and Reflect (blue) as shimmering
  panels in front of their side, a Safeguard glow, Mist haze, Spikes on the ground, and Gen 1's per-Pokémon screens.

All of it is drawn from the view, not from event steps. `viewState` tracks `parties`, `sideConditions` (turn counts
tick down on `turn:end`), `slotEffects`, each battler's `tags`, `stages` and `types`, and `weather` / `weatherTurns`.
`seedView(view, state)` fills in what the battle starts with (the parties, a weather set in the config), since that
emits no event. After every event's steps, `BattleScene._syncIndicators()` hands the view to each part; each one
compares against what it last drew and does nothing when nothing changed. So a new indicator needs a view field and
its drawing, not an `eventSteps` entry.

Hover uses the pointer (`Tooltip`, depth 120); nothing in the battle needs it. The menus take clicks as well
(click to pick, right click to go back, click to move text on, hover or click a Pokémon on the target screen), so the
whole battle can be played with the mouse alone; see UI.md's Pointer section. Every screen that can go back shows a
way to click back: lists (the bag, PP restore) end in CANCEL, and the fight menu, the target screen and a later
Pokémon's command menu show a BACK tab above the bottom row's left end (`layout.back`).

Screenshots (`light` theme; 1920×1080 canvas, FOV 0): [rain, trays, a ball's tooltip, Intimidate's ATK-1](screenshots/indicators-rain.png),
[Light Screen](screenshots/indicators-screens.png), [Leech Seed and Spikes](screenshots/indicators-seed.png),
[sextuple trays](screenshots/indicators-sextuple.png), [sandstorm](screenshots/indicators-sandstorm.png),
[hail](screenshots/indicators-hail.png), [harsh sun](screenshots/indicators-sun.png). The trainer's nameplate:
[single](screenshots/trainer-header-single.png), [triple](screenshots/trainer-header-triple.png),
[boss](screenshots/trainer-header-boss.png), [sextuple](screenshots/trainer-header-sextuple.png).

In the `dark` theme (where the outlined type icons matter most): [rain](screenshots/indicators-rain-dark.png), [Light Screen](screenshots/indicators-screens-dark.png), [Leech Seed and Spikes](screenshots/indicators-seed-dark.png), [sextuple trays](screenshots/indicators-sextuple-dark.png), [sandstorm](screenshots/indicators-sandstorm-dark.png), [hail](screenshots/indicators-hail-dark.png), [harsh sun](screenshots/indicators-sun-dark.png); the trainer's nameplate: [single](screenshots/trainer-header-single-dark.png), [triple](screenshots/trainer-header-triple-dark.png), [boss](screenshots/trainer-header-boss-dark.png), [sextuple](screenshots/trainer-header-sextuple-dark.png).

## Themes and reusable UI

Themes (`theme: 'auto'`, registered keys, `{ extends, windowSkin }` objects, `scene.setTheme`) and the UI kit the
battle is built from (`Window`, `Menu`, `MessageBox`, `addText`, `InputController`, the cursor maths and the battle
widgets) are documented in [UI.md](UI.md).

The battle logic that isn't drawing is pure and tested without Phaser: `viewState.js` (`createView`, `applyEvent`),
`eventSteps.js` (an entry for every event in Events.md; a test fails when one is missing), `commandFlow.js` (requests →
screens → responses, with Back), `labels.js`, `infoBox.js`, `layout.js`, `indicators.js`, `fieldFx.js`, `assets.js`.

## Dev page

`npm run dev`, then `http://localhost:8087/`: a launcher bar above the canvas with **Preset** (every test harness
preset), **Seed**, **Theme**, **Speed** (1/2/4/20×), **Background**, **FOV** (0–10; changes the running battle at once),
**Music** and **SFX** sliders (saved in `localStorage` as `battle:volume`, applied through the registry, so they
change a running battle) and **Start**. The canvas is 1920×1080 (scaled to fit the page), so every FOV step has room.
URL parameters mirror it: `?preset=double-gen3&seed=5&theme=light&speed=2&background=cave1&fov=10`. The test harness's
**Open in Phaser** stores its battle's config and opens `?from=harness`. `window.__battleGame` is the Phaser game.
