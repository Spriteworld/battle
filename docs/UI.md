# UI system

The battle UI is a small kit of themed parts in `src/scenes/ui/` and `src/scenes/input/`, plus the battle's own
widgets in `src/scenes/battle/` built from them. Everything here is exported from `@spriteworld/battle` (and
`/scenes`), so other scenes (character's menus, for one) can use the same windows, menus, text and input.

For the battle screen itself (launching, assets, layouts, info box variants), see [Scene.md](Scene.md).

```
themes.js ──────────────► Window ──► Menu ─────────► FightMenu, command / list / YES-NO menus
 (plain data)               │         MessageBox      BattleInfo, AbilityBar, PartyScreen (party/)
screen.js ──► UiText ───────┘
cursor.js ──► Menu, KitPanel, PartyScreen, MovesPane, LearnMoveScreen
InputController ──► Menu, MessageBox, PartyScreen, LearnMoveScreen, BagScreen, LevelUpBox, BallButton, BattleScene's target screen
pointer.js ──► Menu, PartyScreen, LearnMoveScreen, BagScreen, tapZone, scrollBar, BattleScene's target screen (click = confirm, right click = cancel)
outlineTexture.js ──► BattleInfo, FightMenu, MonCard, MonDetailPane, MovesPane, LearnMoveScreen, SummaryScreen (white-outlined type icons)
unitFrame.js ──► BattleInfo, MonCard, MonDetailPane, SummaryScreen (HP bar, EXP bar, status badge)
```

| File | What it is | Phaser? |
|---|---|---|
| `ui/screen.js` | the 384×216 logical screen, FOV (`screenSize`), camera fit, `TEXT_RESOLUTION` | no |
| `ui/themes.js` | theme data, the registry, window style lookup, HP colours | no |
| `ui/cursor.js` | grid cursor movement and list scrolling | no |
| `ui/UiText.js` | themed, crisp text | yes |
| `ui/Window.js` | a themed window (frame or nine-slice skin) | yes |
| `ui/Menu.js` | a window with a grid or scrolling list and a cursor | yes |
| `ui/MessageBox.js` | typed-out text with a ▼ prompt | yes |
| `input/InputController.js` | keys and gamepad → UI actions, through a handler stack | no import (takes a scene) |
| `input/pointer.js` | `isCancelPress(pointer)` (right button), `inRect(rect, x, y)` | no |
| `ui/outlineTexture.js` | outlined copies of textures (`outlinedTexture`) | yes |
| `ui/BackButton.js` | a small button whose click is Cancel | yes |
| `ui/Tooltip.js` | the one hover tooltip | yes |
| `ui/KitPanel.js` | the pieces menu screens are made of: lists, tabs, pagers, keys boxes | yes |
| `ui/scrollBar.js`, `ui/tapZone.js` | a list's scroll bar; a clickable spot that lights up | yes |
| `ui/itemIcon.js` | which picture an item or bag pocket has | no |
| `ui/darkPictures.js` | pictures dimmed under a dark theme (`DARK_TINT`, `darkPictures`, `isDarkTheme`) | no |
| `ui/tiledTexture.js` | tiled window pictures | no import (takes a scene) |
| `input/buttonLabels.js` | the button names of the device played with last | no |

## The logical screen (`ui/screen.js`)

All UI is laid out in a **384×216** logical screen (`SCREEN_WIDTH`, `SCREEN_HEIGHT`): PokeRogue's 320×180
zoomed out by 1.2. A wider FOV makes the screen bigger (see below). Positions and sizes everywhere in the kit are
logical pixels. The camera does the scaling:

- `fitScreen(canvasW, canvasH, { integer, screen })` returns the zoom that fits the logical screen (384×216, or
  `screen`) in the canvas and the world rect the camera then shows. When the aspect ratios differ, that rect is wider
  or taller than the screen, and the arena background fills it. `integer: true` rounds the zoom down for sharper pixels.
- `applyScreen(camera, w, h, { screen })` sets the zoom and centres the camera. At 960×540 the zoom is 2.5, and at
  1920×1080 it is 5.
- `clipToScreen(camera, w, h, { screen })` does the same with the camera's viewport cut to the screen, so nothing is drawn
  over the bars of a window of another shape. BattleScene calls it on create and on every `resize` (not exported).
- `screenSize(canvasW, canvasH, fov)` is the screen for an FOV step (`FOV_MIN` 0 … `FOV_MAX` 10, `clampFov`): 384×216
  at 0, growing (16:9, even sizes) by up to `MAX_FOV_GROWTH` 1.6 at 10, never so far that the zoom drops under
  `MIN_FOV_ZOOM` 3. Scene.md's Layout section says what the battle does with the extra room.

**Text resolution.** Text is drawn at `TEXT_RESOLUTION` (6) times its logical size and scaled down by 1/6, so the
pixel font stays sharp under a large zoom. `UiText` handles this. Don't create `scene.add.text` directly in UI code,
or it will blur.

## Themes (`ui/themes.js`)

A theme is plain data, with no Phaser objects, so it can be registered, merged and tested anywhere.

| Field | Holds |
|---|---|
| `key`, `label` | registry key and display name |
| `font` | `{ family, size, lineHeight, scale, lineBox, pixelsPerEm }` (see Font below) |
| `text` | text styles by name: `message`, `window`, `windowDim`, `windowSelected`, `info`, `infoDim`, `levelCap` (the level of a Pokémon at the level cap), `title`, `pill`, `tooltip`. Each is `{ color, shadow }` (CSS colours; `shadow: null` for none) |
| `windows` | window styles by role: `default` (required), plus `message`, `menu`, `info`, `infoPlayer`, `infoEnemy`, `tray` (the Poké Ball tray), `tooltip` |
| `indicators` | colours of the battle field's indicators: `pill` (pill fills by tone: `up`, `down`, `seed`, `mind`, `dark`, `trap`, `boost`, `guard`, `sleep`, `neutral`), `pillAlpha`, `ball` (tray balls: `ok`, `status`, `fainted`, `empty`, `band`, `white`) and `screen` (by condition key: `LIGHT_SCREEN`, `REFLECT`, `SAFEGUARD`, `MIST`, `SPIKES`; a pill whose tone is a condition key uses these too). Both built-in themes share one set |
| `colors` | numbers (0xRRGGBB): `hpHigh`, `hpMid`, `hpLow`, `hpBack`, `exp`, `expBack`, `bar` (bar outline), `segment` (boss bar dividers), `highlight` (the picked row and tab, a scroll bar's track), `infoSelected` (the fill of the info box whose Pokémon is choosing or targeted; `highlight` when absent; `infoSelectedFill` places it inside the frame's borders), `shade` (the dim overlay under the party, bag and learn-move screens) |
| `cursor` | `{ char, color }`; `char` is the menu cursor (▶) |

**Built-in themes:** `dark` (the default, PokeRogue's dark windows) and `light` (white windows, Emerald's message
frame, cream info boxes). `themeForGeneration(n)` is what `'auto'` resolves to: `light` for every generation. The
per-generation themes (`gen1`, `gen2`, `gen4`) were removed; a game that wants one registers it (see below). The old
keys `rogue` and `gen3` are now `dark` and `light`.

### Window styles

A window style is either drawn or a texture:

- **Frame** `{ kind: 'frame', fill, fillAlpha, borders, radius, padding }`. `borders` go outermost first, each
  `{ color, width }`; `drawFrame` fills each one as a (rounded) rect inset by the ones outside it, then the fill.
- **Skin** `{ kind: 'skin', key, url, leftWidth, rightWidth, topHeight, bottomHeight, scale, margin, padding,
  tiled, tint, fallback }`: a nine-slice of a texture. The fields match character's `windowSkins.json`, and `skinWindow(entry)`
  turns an entry into a style (texture key `win_<key>`, the one character's Preload already uses).
  - `margin` is the texture's transparent rim. The frame is drawn that far outside the window, so the window's rect is
    the visible frame. Emerald's `speech_em.png` has `{ x: 1, y: 3 }`.
  - Skin textures are at the original games' pixel size (1 texture px = 1 logical px at `scale` 1), so a frame
    matches the rest of the UI. Don't add 2× upscaled art: halve it, and its slice sizes, first.
  - `fallback` is a frame style, drawn when the texture isn't loaded.
  - `tint` is a colour multiplied over the picture (`ui/darkPictures.js` uses it for dark themes).
  - `tiled: true` repeats the texture's edges and middle instead of stretching them, for panels striped in single
    pixels (`ui/tiledTexture.js` makes one texture per size and keeps it).

**Role lookup** (`windowStyle(theme, role)`): `windows[role]`, then `windows.info` for `infoPlayer` / `infoEnemy` /
`tray`, then `windows.default`. A theme only needs to define the roles that look different. No built-in theme defines `menu`, so
menus use `default`.

**Padding** (`windowPadding(style)`) is the content inset, measured from the visible frame. A style's own `padding`
wins, and `padding.right` sets a different right inset (DP's frames have about 21 px of decoration on the right, 8–11 on the left).
Without one, a skin uses 40% of its largest slice and a frame uses its border width + 4 across and + 2 down.
`Window.inner` is the content box this gives.

### Font

UI sizes are PokeRogue's nominal sizes: message 16, info names 12, levels 10, menus 10–11, small labels 8.

- `font.size` is the nominal size the theme is designed around, and `font.lineHeight` is the line pitch at that size.
- Text is drawn at `font.scale` × its nominal size. The Gen3 font draws much bigger glyphs per em than PokeRogue's
  (capitals 0.88 em against 0.57), so the built-in themes use `scale: 0.625`.
- `font.lineBox` (1.25 for Gen3) is the font's line height per em as Phaser measures it. `textStyle` needs it to
  turn the pitch into Phaser's `lineSpacing`.
- `font.pixelsPerEm` (8 for Gen3) is a pixel font's em in font pixels. The text shadow is one font pixel at every
  size (`shadowOffset`), so small text (8–10) gets a thin shadow on its own pixel grid instead of a full logical pixel
  that smears its strokes. Without it the shadow is one logical pixel.

A theme with another font sets its own `scale`, `lineBox` and `pixelsPerEm`. The font file itself is loaded by the page
(`font/gen3.woff2`), not the scene. BattleScene waits for `document.fonts.load()` before drawing, so the first text
isn't drawn in a fallback font.

### Registry and launching

```js
import { registerTheme, resolveTheme, mergeTheme, skinWindow, themeForGeneration } from '@spriteworld/battle';

registerTheme({ key: 'kanto-night', extends: 'light', colors: { hpHigh: 0x40a0ff } }); // then theme: 'kanto-night'
scene.scene.start(SCENE_KEY, { battle, theme: 'auto' });                             // themeForGeneration (light)
scene.scene.start(SCENE_KEY, { battle, theme: { extends: 'light', windowSkin } });  // a character windowSkins.json entry
```

`resolveTheme(spec, { generation })` turns what a battle is launched with into a full theme:

| `spec` | Result |
|---|---|
| `undefined`, `null`, `''` | `dark` |
| `'auto'` | the generation's built-in theme |
| a key | that registered theme (an unknown key throws a `RangeError` listing the known ones) |
| an object | merged over `spec.extends` (a key or `'auto'`; default `dark`). `windowSkin` replaces the message window, and its `textColor` sets the message text colour with no shadow |

`mergeTheme(base, overrides)` merges each section two levels deep. For example, `{ windows: { info: { fill } } }`
changes only the info window's fill. Arrays (such as `borders`) and plain values replace. Registered themes are
frozen.

**Textures.** `themeTextures(theme)` lists every skin texture a theme needs (`{ key, url }`, with `url` under the
scene's `basePath`). `preloadBattle` loads them. A scene that uses a skinned theme must load them too, or its windows
fall back to the frame style.

**Switching at runtime.** `BattleScene.setTheme(theme)` resolves the new theme and re-skins the message box, info
boxes, field indicators, menus (but the fight menu; see Known gaps), buttons, and the party, learn-move, bag and level-up
screens in place, through each part's `setTheme`. A new
theme's skin textures are not loaded on a switch, so use a theme whose textures are already loaded. Otherwise its
windows show the fallback frame.

**Other helpers:** `hpColor(theme, ratio)` gives the HP bar colour (green above 1/2, yellow above 1/5, red below,
as in the main games).

## Text (`ui/UiText.js`)

```js
const t = addText(scene, x, y, 'Lv12', theme, 'info', { size: 10 });        // added to the scene
const u = addText(scene, x, y, 'PP', theme, 'window', { size: 8, add: false }); // for a container
setTextStyle(t, otherTheme);           // re-theme, same style name
setTextStyle(t, theme, 'windowSelected'); // another style
```

- `textStyle(theme, styleName, { size, wrap, align })` builds the Phaser style: font size × `TEXT_RESOLUTION`, the
  line spacing from `font.lineHeight` and `lineBox`, and word wrap (`wrap` is in logical px).
- `addText` applies the style's drop shadow, one font pixel down and right (`shadowOffset`, in `TEXT_RESOLUTION` units). It also stores the style name and
  options on the text (`getData('uiStyle')`), so `setTextStyle` can restyle it later without being told them again.
- An unknown style name falls back to `window`.
- `inkBounds(text)` gives the first and last rows a text actually draws on (shadow included), in logical px from its
  top, by reading its canvas. Null when there is nothing drawn or no readable canvas.
- `inkWidth(text)` is a text's glyph width without the 1px of shadow room `textStyle` pads on its right. Labels in
  fitted boxes (pills, chips, status badges) size from it, so they don't get that room twice.
- `capsInk(scene, theme, styleName, size)` measures where capitals' ink starts and ends in that style (`inkBounds`
  on a probe, cached per font, size and shadow; null in Jest). `capsCentreY(ink, height, fallback)` turns it into the
  y that centres a label in a box of that height. Pills, chips and the status badges (`FNT`, `PSN`; `BADGE` in
  `infoBox.js`, as wide as their label) use them.
- `centreTextOn(text, centreY, { scene, theme, style, size, own })` puts a text's caps (`capsInk`; its own ink with
  `own: true`, for marks like ♂ or ★) on the line `centreY`. With `pixelArt` on, Phaser floors a text's (and an
  image's) x / y to a whole logical pixel, which at zoom 5 moves it up to 5 screen px; so the text's y is the whole
  part and the fraction goes in its y origin, which isn't floored. Set the x origin before calling it; an empty text is
  measured as a one-line `'HE'`. The party screens' rows use it (docs/SharedPartyUI.md, Rows).

## Window (`ui/Window.js`)

`new Window(scene, x, y, w, h, { theme, role, add })` is a `Container` whose first child is the background (a
NineSlice or a Graphics). Add content in the window's own space, where (0, 0) is its top-left corner and `inner` is
the content box.

```js
const win = new Window(scene, 8, 130, 200, 44, { theme, role: 'message' });
win.add(addText(scene, win.inner.x, win.inner.y, 'Hello', theme, 'message', { add: false }));
```

- `setTheme(theme)`, `setRole(role)` and `resize(w, h)` rebuild only the background, so the window's children stay.
- `add: false` keeps it off the display list, for putting it inside another container (Menu, MessageBox and
  BattleInfo all do this).
- If a skin's texture is missing, the window draws `style.fallback`, or the theme's `default` window when there is
  no fallback.
- `drawFrame(graphics, x, y, w, h, style)` draws a frame style into your own Graphics. Use it to draw several frames
  on one Graphics.

## Menu (`ui/Menu.js`)

A window with a grid of labels and a cursor. It only shows options and moves the cursor. What a choice means is up
to the caller.

```js
const menu = new Menu(scene, { x: 266, y: 168, width: 118, height: 48 }, {
  theme, input, columns: 2, columnWidths: [58], textSize: 11,
  items: [{ label: 'FIGHT', value: 'fight' }, { label: 'BAG', value: 'bag' },
          { label: 'POKéMON', value: 'pokemon' }, { label: 'RUN', value: 'run', disabled: true }],
});
const picked = await menu.select(); // { index, item } or null on cancel
menu.hide();
```

| Option | Default | |
|---|---|---|
| `items` | `[]` | `{ label, value?, disabled?, detail?, detailColor?, detailSize?, cancel? }`. `detail` is right-aligned on the same row (PP, item counts), in its own colour and size if given. An item with `cancel: true` resolves `null` when picked, as Cancel does: a list's CANCEL entry |
| `columns` | 1 | items fill rows left to right |
| `columnWidths` | even split | widths of every column but the last. The command menu's first column is 58 px |
| `rowHeight` | 16 | |
| `rows` | fits the window | visible rows. A single column scrolls past them, with a scroll bar |
| `role` | `'menu'` | window role in the theme |
| `cancel` | true | whether Cancel resolves `null`. With `false`, Cancel is ignored |
| `onPick(index)` | | for a menu something else moves (`input: null`, no `select()`): takes the pointer's clicks, null for a right click |
| `onMove(index, item)` | | called when the cursor moves and when `select()` starts (FightMenu updates its info pane with it) |
| `onAction(action)` | | gets each action first; returning true means it was used |
| `above` | | a BackButton over the menu, which Up from the top row reaches |
| `textSize` | theme size | nominal size of the labels |

- **Cursor movement** comes from `moveCursor` (below). It stops at the edges of a grid, like the battle menus in the
  main games, and wraps Up / Down in a single column.
- **Disabled items** are drawn in `windowDim` and *can* be confirmed. `select()` returns them, so the caller can say
  why they can't be picked ("There's no will to fight!"). The selected item is drawn in `windowSelected`.
- `select()` shows the menu and takes the input until a choice is made. The menu stays on screen afterwards until
  `hide()`.
- `setItems(items, index)` keeps the cursor index when it still exists. `setIndex(i)` moves it.
- `setRect(rect)` moves and resizes the window and re-lays the labels out (BattleScene's live FOV change).
- The cursor is centred on its label by their drawn pixels, not their font boxes: the ▶ can come from a fallback
  font with different metrics, and labels can be any `textSize`. `centreTextOn` places both on the row's middle line
  (the ▶ by its own ink, labels by their capitals), and the rows stand centred in the window's height.
- Menus render at depth 110.
- **The mouse works too.** Each drawn label has a Zone over its cell (a hand cursor): hovering moves the cursor
  there, a click picks it (as Confirm would, so a disabled item is still returned), and a right click anywhere on a
  label is Cancel. The wheel moves the cursor a row in a one-column list that fits; a longer one scrolls, by the wheel or its scroll bar. All of it
  only works while the menu has the input (`input.isActive(handler)`), so clicking a menu under a submenu does
  nothing, as a key press wouldn't reach it either.

## MessageBox (`ui/MessageBox.js`)

The text box along the bottom. It types text out one character at a time (20 ms each, as in PokeRogue) and shows a
bouncing ▼ while it waits.

```js
await box.show('Wild POOCHYENA appeared!');                  // types, then waits for confirm
await box.show('Go! TREECKO!', { autoAdvance: 900 });         // or moves on by itself after 900 ms
await box.show('What will TREECKO do?', { wait: false });     // resolves once typed; text stays
box.prompt('Use which item?');                                // shows at once, takes no input (a menu has it)
box.clear();
```

- While text is typing, Confirm or Cancel shows the rest of it at once. Once typed, either key moves on.
- A click anywhere on the game counts as Confirm while the box has the input, so the mouse can carry the messages on.
- `charDelay` 0 shows each message whole. BattleScene passes `20 / speed`.
- `autoAdvance` is a per-box default that `show` can override. `null` waits for the player.
- `setWrapWidth(w)` narrows the text so it doesn't run under the command menu; `setWrapWidth(null)` restores it.
- `setRect(rect)` moves and resizes the box, keeping the text and the ▼ in place inside it.
- `format(text)` is applied to every message (launch data `formatText`, for the game's placeholders).
- The box renders at depth 100, under menus.

## Input (`input/InputController.js`)

The controller also says which device was used (`input/buttonLabels.js`: `keyboard`, `xbox`, `playstation`), and key hints
are shown in its buttons' names. Write a hint for the keyboard and draw it with `KitPanel.hintOn` / `hints`, or keep any text
right with `followDevice(text, () => keyHint('Z OK   X BACK'))`.

The controller turns keys and gamepad buttons into UI actions: `up`, `down`, `left`, `right`, `confirm`,
`cancel`, `tabLeft`, `tabRight`.

| Action | Keys | Gamepad (standard mapping) |
|---|---|---|
| up / down / left / right | arrows, WASD | d-pad (buttons 12–15) |
| confirm | Z, Enter, numpad Enter, Space | A (0) |
| cancel | X, Escape, Backspace | B (1) |
| tabLeft / tabRight | – / R | L (4) / R (5) |

`tabLeft` / `tabRight` change the bag's pocket and the summary's page, as ◄ ► do there; `tabRight` on
the command menu is the quick ball button (`BallButton`); other screens ignore them. `controls.onRelease(fn)` says when a
key or pad button comes up.

**L=A.** While the game's registry holds true under `L_IS_A_KEY` (`'input:lIsA'`, exported from `/scenes`), L is a
second A: it sends `confirm`, and R still changes the tab. The host sets it (character: the OPTION screen's L Button);
`EvolutionScene` follows it too.

**Gamepad.** The controller reads every connected pad: the d-pad, the left stick (past `STICK_THRESHOLD`, 0.5, on
its stronger axis only: `actionForStick(x, y)`), A, B, L and R. A direction held on the d-pad or the stick repeats after
`PAD_REPEAT_DELAY` (400 ms), then every `PAD_REPEAT_RATE` (80 ms); confirm and cancel don't repeat. The stick and the
repeat are polled on the scene's `update` (`pollPads(time)`). A stick held the same way as a held d-pad button
doesn't move twice. The host game's Phaser config needs `input: { gamepad: true }` ([Integration.md](Integration.md)),
and so does the dev page (`src/dev/main.js`).

**On-screen controls.** Touch buttons don't fake key events. They emit the action on the game bus instead:
`game.events.emit(UI_ACTION_EVENT, 'confirm')` (`UI_ACTION_EVENT` is `'input:action'`, exported from `/scenes`).
Every InputController built with a scene listens for it, and so does EvolutionScene (confirm and cancel). It ignores
anything that isn't a UI action. Character's `MobileControls.vue` sends each press this way, and the dev
page's touch pad does the same (see below).

**The handler stack.** Only the top handler hears input, so a submenu takes the input and gives it back when it
closes:

```js
const input = new InputController(scene);       // listens to scene.input.keyboard / gamepad
const remove = input.push((action) => { ... });  // now the active handler
remove();                                        // removes it wherever it is in the stack
input.dispatch('confirm');                        // drive it by hand (tests, the harness); false if nobody heard
```

Menu, MessageBox, LevelUpBox and the party, learn-move and bag screens (`select`) each push a handler for as long as they wait, and remove it when they resolve.
`isActive(handler)` says whether a handler is the one hearing input now (top of the stack, input enabled); pointer
input asks it first, so clicks follow the same stack as keys. A
Phaser-less `new InputController()` (no scene) works with `dispatch` alone, which is how the pure tests drive
screens. `enabled = false` drops all input. `destroy()` unhooks the listeners, and BattleScene calls it on shutdown.

`actionForKey(code)`, `actionForPadButton(index, { lIsA })` and `actionForStick(x, y)` expose the mapping for anyone remapping or testing it.

**Pointer.** The mouse (or a tap) drives the same handlers, through the widgets rather than the controller. A widget
keeps the handler it pushed, and on a click checks `input.isActive(handler)`, then sets its cursor and calls
`handler('confirm')`; a right press (`isCancelPress(pointer)`, from `input/pointer.js`) calls `handler('cancel')`.
BattleScene disables the browser's context menu on the canvas, so the right button is free for Cancel. On the target
screen, hovering a Pokémon or its info box aims at it (`_battlerAt`, by the box rect and `battlerRect`), a click picks
it, and a right click anywhere goes back.

**Tabs.** Every tab opens with a click or a tap: the summary's pages, a `KitPanel` strip (`tabs`, with `onTab(i)`), and a
pager's halves and icons (`pager`, with `onPage(i)`; `iconRow`, with `onPick(i)`). Each lays a `tapZone(scene, rect,
onPress, listening)` (`ui/tapZone.js`, exported) over the spot, which lights up under the mouse (`hoverWash` and `onHover`, also exported,
for a spot of your own; `onHover` also ends when the mouse leaves the canvas, which Phaser's `pointerout` doesn't; anything clickable without a cursor needs it, as the light theme's selected ink is its plain one). A press may redraw the screen, and with it the zone.
`KitPanel`'s `listening` and the summary's say whether clicks count now.

**Scroll bars.** A list with more rows than show has a bar on its right: `KitPanel.list` and `Menu` draw it, and `scrollBar(scene, opts)`
(`ui/scrollBar.js`, exported) makes one for a list of your own. Drag its thumb, or press anywhere along it. The list's
`onScroll(top, cursor)` keeps both and draws again: the cursor comes along, as a list always shows its cursor's row
(`cursorInView`, never on a heading). The drag goes on through the redraw, on the new bar in the same place. `isScrolling(scene)` says a bar
is held, for a screen with pointer handling of its own. Without `onScroll` the bar only shows the place.
The mouse wheel scrolls the newest list on screen that has the input, wherever the mouse is: three rows a notch, a trackpad's
small turns adding up. A list drawn `idle` (something over it has the input) leaves the wheel alone; `wheelScrolls(scene)` says
a list takes it now, for a screen that otherwise moves its cursor with it.

**A visible way back.** Right click and the cancel key aren't there on a touch screen, and a mouse user may not
guess them, so every screen that can go back shows something to click. A list ends in a CANCEL entry
(`withCancel(items)` in `battle/labels.js`, a `cancel: true` item): the PP-restore list. The bag's keys box goes back when clicked. The learn-move,
catch and YES / NO lists already have their own last entry. The other screens get a **BackButton**
(`ui/BackButton.js`): a small `menu`-role window with a label (`BACK`) and a Zone over it, whose click is
`input.dispatch('cancel')`, so it goes to whoever has the input, exactly as X would. It does nothing while hidden,
lights up on hover, and has `setRect` and `setTheme`. The keys and a pad reach it too: a Menu given it as `above` goes to it with Up from
its top row (Confirm there is Cancel, Down comes back), and on the target screens Up and Down stop at it past the first and last candidate.
`setFocus(on)` lights it up. BattleScene keeps one at `layout.back` (a 36×14
tab at the left, on the bottom row's top edge, depth 112) and shows it while a screen waits when
`hasBackButton(screen)` says so: the fight menu, the target and ball-target screens, and a command screen that can
go back (a later Pokémon's in a double battle).

**Dev page touch pad.** `index.html` has an on-screen d-pad with A/B buttons under the canvas. It shows on touch
screens (`pointer: coarse`) or with `?touch=1`, and each press emits `UI_ACTION_EVENT`.

## Outlined textures (`ui/outlineTexture.js`)

`outlinedTexture(scene, key, { radius = 12, color = '#ffffff' })` returns the key of a copy of a loaded texture drawn
over its own silhouette, grown by `radius` texels of a 128 px icon in `color` (scaled with the texture's size). It is made once (a canvas texture named
`<key>-outline-<radius>`, plus `-<hex>` for a colour other than white, smoothed with LINEAR) and reused after. The
type icons use it, so the dark-on-dark icons (Dark, Ghost, Poison) still read on a dark window: BattleInfo's tiny icons
use radius 12 (of the 128 px source), FightMenu's 16 px icon radius 8. Where no copy can be made (no `document` or
`createCanvas`, as in Jest, or the texture isn't loaded) it returns `key` unchanged. `outlineOffsets(radius)` (the
stamp offsets: rings every `ceil(radius / 3)` texels, points a multiple of 4 so the axes are covered) and
`outlineKey` are exported for tests.

`inkBox(scene, key)` is the box round a texture's drawn part (alpha over half), as fractions of its size, and
`inkCentre(scene, key)` its middle (each measured once, kept in the texture's `customData`; the whole image, so
`{x: 0.5, y: 0.5}`, with no canvas). `placeIconOnInk(image, key,
x, y, size)` puts a square icon in its box at a whole-pixel top and shifts its y origin so the art's centre is the
box's centre: the Dragon type icon's art sits 0.44 px high at 8 px, about 2 screen px at zoom 5. The party screens'
type, move-type and category icons use it. `outlinedTexture`, `inkBox`, `inkCentre` and `placeIconOnInk` are
exported from the package: character's Pokédex uses them. It centres its list icons and sprites on their ink with
`inkCentre`, and sizes its entry card's sprite by its `inkBox`, so a small Pokémon is drawn larger than a big one.

## Cursor maths (`ui/cursor.js`)

- `moveCursor(index, action, { count, columns, wrap })` gives the new index on a grid filled row by row. It returns
  the same index when the move would leave the grid. `wrap` only applies to Up / Down in a single column.
- `scrollTop(index, top, visible)` gives the first visible row that keeps `index` in view.

Both are pure and covered at the edges by `cursor.test.js`. A custom screen should use them, so it moves the same way
as the rest of the UI. PartyScreen does.

## The battle widgets (`battle/`)

These are built from the kit. Each one takes the theme and the scene's InputController.

| Widget | Built from | Notes |
|---|---|---|
| `BattleInfo` | Window (`infoPlayer` / `infoEnemy`), text, a Graphics for bars | one per battler. Variants and positions come from `layout.js` / `infoBox.js` (see Scene.md). `setHp` / `setExp` / `fillExp` / `show` / `moveTo` return Promises after their tweens; `bob(on)` marks the battler choosing or targeted. Depth 50 |
| `AbilityBar` | Window (`info` role), text | one per side (`layout.abilityBars`): on an `ability` step it slides in from its side's screen edge with `ZUBAT's` / `INTIMIDATE` (`labels.abilityBarText`), a PokeRogue passive tagged PASSIVE in the `windowSelected` colour, and slides out after 1.8 s (÷ speed); it doesn't hold up the battle text. `place(spot)` for a new layout. Depth 55 |
| `BackButton` | Window (`menu` role), text, a Zone | at `layout.back`, shown on the fight, target and backable command screens (above). Depth 112 |
| `BallButton` | Window (`menu` role), the ball's icon, text, Zones | at `layout.ball` on the command screen of a wild battle, with launch data `ballButton` and a ball to throw (`_ballsToThrow`). R held + ◄ ► changes the ball, letting go throws it, Cancel puts it away; a click throws or, on an arrow, changes it. Depth 112 |
| `FightMenu` | a 2×2 Menu (`layout.moves`) + an info pane Window (`layout.moveInfo`) | `select(moves, foes)` → moveIndex or null. The pane shows type and category icons, PP (coloured by `ppColor`), power and accuracy of the highlighted move; with `moveInfo`, a row of Pills beside the BACK button says more (`moveExtraPills`; Hidden Power's own type and power first, and the category icon is its own). A word beside each move says how it does when that holds for every foe (`moveEffectiveness`); the target screen says it for each foe (`targetPrompt`). `setLayout(layout)` moves both |
| `PartyScreen` (`party/`) | a shade, six `MonCard`s (unit frames in a column), a `MonDetailPane` (or a `MovesPane`, for CHANGE MOVES), a `message` Window, a sub-menu Menu, a `SummaryScreen` | shared with character's pause menu; see [SharedPartyUI.md](SharedPartyUI.md). Reads **mon views** (`battlerToMonView`). `select(party, { prompt, canBack, menu })` → `{index, value}` or null; SHIFT / SUMMARY / CANCEL on a card (`BATTLE_PARTY_MENU`), SUMMARY shows MOVES / STATS / INFO. `handle(action)` for hosts with their own input. `setScreen(screen)` re-centres it on a new logical screen. Depth 200 |
| command menu | Menu, 2 columns, `columnWidths: [58]` | FIGHT / BAG / POKéMON / RUN (`labels.commandItems`); SHIFT in place of a RUN that can't be used, when the Pokémon can shift in a triple battle; BALL / BAIT / ROCK / RUN in the Safari Zone. Cancel in a wild battle moves the cursor to RUN |
| `SafariBox` | Window, text | the balls left, in place of the player's info box in the Safari Zone |
| `LevelUpBox` | Windows (`menu` role), text | the stats gained, then the new ones, with a banner for a Pokémon not on the field (see [Scene.md](Scene.md#layout)). Not exported. Depth 112 |
| `LearnMoveScreen` (`party/`) | a shade, three `menu` Windows (the list, two panes), a `message` Window | the four moves and the new one, with the details of the move to forget and of the new move, and DON'T LEARN under them; shared with character, see [SharedPartyUI.md](SharedPartyUI.md#learning-a-move). `select()` → move index or null |
| list menu | Menu, 1 column (`layout.list`) | PP restore (ending in CANCEL), balls to throw |
| `BagScreen` | a shade and a `KitPanel` over the whole screen | BAG: the pockets with something to use in a battle (`BATTLE_POCKETS`: ITEMS, MEDICINE, POKé BALLS), their icons, the item's card, its description and the list, drawn as character's bag. ◄ ► (or the two halves of the pocket's box) change the pocket, ▲ ▼ and the wheel the item. Opens on the pocket it was left on, else the first with something in it |
| `KitPanel` (`ui/KitPanel.js`) | Windows, Menus, text and images in one container | the pieces both bags and character's other menu screens are made of: `pager`, `tabs`, `iconRow`, `list`, `scrollBar`, `pips`, `bar`, `menuOn`, `hints` (the keys box), `message`, `art`; `columnLayout(rect, …)` places them. `itemIcon.js` names the item and pocket icons |
| YES / NO | Menu (`layout.yesNo`) | the yes or no questions: deleting a move for a new one, giving the new one up, shifting before the enemy's next Pokémon, and `onCatch`'s `confirm` |
| `Tooltip` (`ui/Tooltip.js`) | Window (`tooltip` role), text (`tooltip` style, 8 px) | the screen's one hover tooltip. `bind(target, getText)` makes a game object interactive and shows `getText()` under it (over it when there is no room; `placeTooltip`, pure) on pointer-over. Only shown objects in shown containers react. `hideWithin(root)` hides it when a widget redraws. Depth 120 |
| `Pill` | a Graphics, text (`pill` style, 8 px), a Zone | a small rounded label `{ label, tone, tooltip, color? }`. Its fill is its own `color` when it has one (the Tera pill), else `indicators.screen[tone]`, else `indicators.pill[tone]`, else neutral (`pillFill`); a light fill gets dark text (`pillTextOn`). Used for Tera, stat stages and volatiles, side conditions and the weather |
| `SideHud` | Window (`tray` role), a Graphics for 7×7 pixel balls (`ballPixels`), a Zone per ball, Pills | one per side at `layout.huds[side]`: the party's Poké Ball tray (fine, statused, fainted, empty slot; hover for name, level, HP), then a chip per side condition (`L.SCRN 5`, `SPIKES ×2`, `WISH`), the player's led by the whole field's (`TRICK 4`). The player's runs left from above their boxes, led by the scene's `playerName` launch data when given (the Showdown viewer's). The enemy's tray shows in trainer battles only, led by the trainer's name (`name` option, `setTrainerName`; `info` text), with the row above the enemy's boxes (`battleLayout(…, { trainer: true })`); a wild side's chips run right from under its boxes. At the start the tray slides in (`slideIn`). Depth 50 |
| `WeatherView` | a Rectangle tint, a particle emitter, a Pill | the weather's tint (depth 40), its particles (depth 41; rain, sand, snow, hail, sun glints, fog, wind, ash, from `fieldFx.js`) and a chip at `layout.weather` (top right) with the turns left |
| `DamageNumbers` | a Text per number (theme font, own colours, dark outline) | `pop(battlerIndex, sprite, { amount, style, crit, effectiveness })` splashes HP lost or gained on its sprite: pops up, hangs, floats off as it fades. An attack's crit is bigger and red, super effective orange, not very effective grey; other damage plain white, a heal green with a + (`damageNumberLook`); numbers on one Pokémon fan out (`damageNumberSpot`). `clear()` removes them. Depth 52; see [Scene.md](Scene.md#damage-numbers) |
| `SideEffectsView` | a Container per effect: Graphics, particles | Light Screen / Reflect as shimmering panels in front of their side's Pokémon (stepped when both are up), Safeguard as a glow at their feet, Mist as drifting haze, Spikes on the ground, Gen 1's screens and Mist around one Pokémon. `sync(view)` diffs by id (`side:1:REFLECT`, `battler:0:LIGHT_SCREEN`); effects fade in and out |

`BattleInfo` draws the level in the `levelCap` colour for a Pokémon of yours at the cap, and a small ball in the status spot
of a wild one whose species you have caught. It also shows the battler's **type icons** on its name row, just left of the level (`typeIconSpots`, outlined
white by `outlinedTexture`), tooltips on its HP bar (`hpTooltip`, the player's side only) and gender mark (`Male` / `Female`), and its
**pills** (`infoPills`: `TERA` in the Tera type's colour, volatiles such as Leech Seed and Confusion, then stat stages `ATK+2`, each with a tooltip) beside
the box on the field side (`spot.pills`, rows from `flowPills`). Pills that don't fit collapse into a `+N` pill whose
tooltip lists them. A box in two columns (4+ a side) has no room beside it and shows a column of coloured dots inside
its edge instead, with one tooltip for them all.

The pure parts are `battle/indicators.js` (pill, chip, ball and tray descriptors, `flowPills`, colours) and
`battle/fieldFx.js` (particle textures, `WEATHER_FX`, `weatherEmitter`, the side and barrier geometry,
`spikePoints`).

Labels, prompts and the "why can't I pick this" text live in `battle/labels.js` (pure).

### How a choice flows

`CommandFlow` (`battle/commandFlow.js`, pure) turns an engine request into a stack of screens. BattleScene shows
each one with the widget for its `kind` and passes the answer back:

```
request ──► CommandFlow.screen ──► BattleScene._showScreen(screen)  (widget awaits input)
                ▲                          │
                │      choose(value) ◄─────┤ a value
                │      back()        ◄─────┘ BACK (cancel)
                └── next screen, or flow.response ──► driver.submit(response)
```

`choose` returns `{ error }` for an option that can't be picked. The scene then says why (`labels.errorText`) and
shows the same screen again. The UI never decides what is legal: disabled flags and errors come from the request, and
the widgets only show them. The full screen graph is in the header of `commandFlow.js`.

### Draw order

| Depth | What |
|---|---|
| 0–1 | arena background and bases |
| 2 | Spikes; the flash when a thrown ball opens |
| 5 | trainer sprite |
| 9–9.5 | a move animation's background, and its graphics behind the Pokémon |
| 10–21 | battler sprites (enemy 10–11, player 20–21); a Substitute doll just in front of its Pokémon |
| side's front + 0.5 | that side's screens, Safeguard, Mist (enemy ≈11.5, player ≈21.5) |
| 30 | a move animation's graphics in front |
| 40 | weather tint |
| 41 | weather particles |
| 50 | info boxes, HUD rows (trays, chips), weather chip |
| 52 | damage numbers |
| 55 | ability bars |
| 60 / 61 | thrown ball / its particles |
| 100 | message box |
| 110 / 111 | menus / fight info pane |
| 112 | BACK and ball buttons, level-up box |
| 120 | tooltip |
| 200 | party, bag and learn-move screens |

## Using the kit in another scene

```js
import {
  InputController, Window, Menu, MessageBox, addText, applyScreen, resolveTheme, themeTextures,
} from '@spriteworld/battle';

class ShopScene extends Phaser.Scene {
  preload() {
    this.theme = resolveTheme('light');
    for (const t of themeTextures(this.theme)) this.load.image(t.key, `${basePath}${t.url}`);
  }

  async create() {
    applyScreen(this.cameras.main, this.scale.width, this.scale.height); // lay out in 384×216
    const input = new InputController(this);
    this.events.once('shutdown', () => input.destroy());

    const box = new MessageBox(this, { x: 0, y: 168, width: 384, height: 48 }, { theme: this.theme, input });
    const menu = new Menu(this, { x: 232, y: 8, width: 148, height: 120 }, {
      theme: this.theme, input, items: [{ label: 'POTION', detail: '¥300', value: 'potion' }],
    });
    const picked = await menu.select();
    menu.hide();
    await box.show(picked ? 'Thank you!' : 'Come again!');
  }
}
```

Things to keep:

- Lay out in logical pixels and let the camera scale (`applyScreen`). If the scene shares a camera that doesn't use
  it, the UI's sizes come out wrong.
- Create one InputController per scene. Don't attach your own key listeners alongside it, or both will react.
- Load the page font before showing text, as BattleScene does.

## Testing

The parts without Phaser have unit tests next to them (`screen`, `themes`, `cursor`, `UiText`, `pointer`,
`buttonLabels`, `InputController`), and so do the pure battle helpers (`commandFlow`, `labels`, `infoBox`, `layout`,
`indicators`, `fieldFx`). Most of the kit (Window, Menu, MessageBox, Tooltip, BackButton) and the battle widgets have
tests under the fake scene systems; see [Testing.md](Testing.md). All of it also runs in the browser, in the Playwright
tests in `e2e/`, and they can be tried on the dev page (`npm run dev`, with **Theme** to pick the theme a battle starts in).

## Known gaps

These are in the code as it stands:

- **FightMenu isn't re-themed.** It has no `setTheme`, and `BattleScene.setTheme` skips it. After a live theme switch,
  the fight menu and its info pane keep the old theme until the scene restarts.
- **The `menu` and `menuSelected` roles aren't defined** in any built-in theme, so they fall back to `default`. The
  cursor's party card has its own picture, or the `infoSelected` fill where the pictures aren't loaded.
- **Unused theme fields:** `cursor.color` (the cursor is drawn in the `window` text style). Nothing here uses the `title`
  text style either, but character's Pokédex does.
- **The summary takes little of the mouse.** Its tabs open with a click; the Pokémon, the moves and going back are keys
  only. In EvolutionScene a click only continues; stopping the evolution takes the cancel key, pad B or the touch bus.
- **The party list has no visible way back yet.** Its per-Pokémon menu ends in CANCEL, but backing out of the card
  list itself takes a right click or the cancel key; its shade (depth 200) covers the battle's BACK button.
- **EvolutionScene doesn't use the kit.** It draws its own text with a fixed font and colours, so it ignores themes.
