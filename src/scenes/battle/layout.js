/**
 * Where everything sits on the logical battle screen for each format: the two arena bases, each battler's
 * sprite (bottom-centre anchor), each info box, and the bottom windows. Pure data, no Phaser, so every
 * format is checked by tests (on screen, no overlapping boxes).
 *
 * The screen is `SCREEN_WIDTH` × `SCREEN_HEIGHT` (384×216) at the narrowest FOV and grows with it (see
 * `screen.js` `screenSize`). Sprites, info boxes, text and the bottom windows keep their size; the field spreads
 * out: the bases and the space between the Pokémon grow with the screen, the boxes stay on the edges.
 *
 * battlerIndex = slot × 2 + side (0 player, 1 enemy). As in PokeRogue, slot 0 is the leftmost on screen on both
 * sides, and in doubles the left Pokémon stands 8px further back.
 */

import { SCREEN_WIDTH, SCREEN_HEIGHT } from '../ui/screen.js';
import { battlerIndexOf } from '../../engine/field/BattleField.js';

/** The arena bases (256×128) are drawn at this scale; the 512×288 background at this or more, to cover the screen. */
export const ARENA_SCALE = SCREEN_WIDTH / 512;

/** Height of the message / command / fight row at the bottom. */
export const BOTTOM_HEIGHT = 48;
/** Top of the bottom row on the narrowest screen (`layout.bottomY` on any screen). */
export const BOTTOM_Y = SCREEN_HEIGHT - BOTTOM_HEIGHT;

/** The narrowest screen, and the default. */
export const DEFAULT_SCREEN = Object.freeze({ width: SCREEN_WIDTH, height: SCREEN_HEIGHT });

/** The field's positions are PokeRogue's on 320×180, scaled to the logical screen (sprites are not: zoomed out). */
const FIELD_SCALE = SCREEN_WIDTH / 320;
const field = (x, y) => ({ x: Math.round(x * FIELD_SCALE), y: Math.round(y * FIELD_SCALE) });

// The enemy base is PokeRogue's (236, 80). The player's sits higher than PokeRogue's (106, 144) so its Pokémon's
// feet show above the message box: sprites stand on their feet (the scene anchors each one at its lowest opaque row).
// Both are for the narrowest screen; a wider one moves them out in proportion.
const ENEMY_BASE = field(236, 80);
const PLAYER_BASE_X = field(106, 0).x;

/** Sprite foot position relative to its base's centre (a little in front of it). */
const FOOT_DY = 4;

/** With this many or more on the player's side, the info boxes go in two columns under the enemy's base. */
const PLAYER_TWO_COLUMNS = 4;
/** With this many or more on the enemy's side (a 6v6), its boxes go in two columns too. */
const ENEMY_TWO_COLUMNS = 6;

/**
 * Info box sizes by variant: `full` (name, level, HP bar; the player's adds HP numbers and EXP), `compact`
 * (smaller, for triples), `mini` (one name row and a bar, for 4+ battlers a side), `boss` (wide, with segments).
 */
export const INFO_SIZES = {
  full: { enemy: { width: 128, height: 28 }, player: { width: 128, height: 40 } },
  compact: { enemy: { width: 104, height: 23 }, player: { width: 104, height: 23 } },
  mini: { enemy: { width: 86, height: 17 }, player: { width: 86, height: 17 } },
  boss: { enemy: { width: 156, height: 30 }, player: { width: 156, height: 30 } },
};

const MARGIN = 4;
const GAP = 1;

/** The command menu and move-info pane widths along the bottom row (right-aligned). */
const COMMAND_WIDTH = 118;
/** The ability bar (`AbilityBar`): PokeRogue's popup naming the ability that just went off. */
export const ABILITY_BAR = Object.freeze({ width: 116, height: 28 });

/** The BACK button's size: a tab on the bottom row's top edge, at the left. */
export const BACK_BUTTON = Object.freeze({ width: 36, height: 14 });
/** The quick ball button's size: at the left, over the BACK button's place. */
export const BALL_BUTTON = Object.freeze({ width: 36, height: 38 });
const MOVE_INFO_WIDTH = 80;

/** Ball tray geometry (`SideHud`): ball size and gap, and the tray window's padding. */
export const TRAY = Object.freeze({ ball: 7, gap: 1, padX: 3, padY: 2 });
/** Height of the side HUD row: the ball tray and the condition chips. */
export const HUD_HEIGHT = TRAY.ball + TRAY.padY * 2;

/**
 * Width of a ball tray of n balls.
 *
 * @param {number} n
 */
export function trayWidth(n) {
  return TRAY.padX * 2 + n * TRAY.ball + Math.max(0, n - 1) * TRAY.gap;
}

/** Pills beside an info box (`BattleInfo`): height, the gap between pills and rows, text size, and the row's room. */
export const PILL = Object.freeze({ height: 8, gap: 1, padX: 2, textSize: 8, maxWidth: 88 });
/** How far the side HUD's chips may reach from its anchor. */
const HUD_MAX_WIDTH = 168;

/**
 * @typedef {object} BattlerSpot
 * @property {number} x sprite bottom centre
 * @property {number} y
 * @property {number} scale sprite scale
 * @property {number} depth draw order (further back is lower)
 * @property {number} side
 * @property {number} slot
 */

/**
 * @typedef {object} InfoSpot
 * @property {number} x top-left
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {'full'|'compact'|'mini'|'boss'} variant
 * @property {number} side
 * @property {number} slot
 * @property {PillSpot} pills where the box's pills go
 */

/**
 * Where an info box's pills go, box-local. `row`: rows of pills beside the box on its field side, from `x` (the
 * row's left edge for `dir` 1, its right edge for `dir` -1), `rows` of them within the box's height. `dots`: a box
 * with another box on its field side (two columns) shows a strip of small dots inside its edge instead, and the
 * pills' names in a tooltip.
 *
 * @typedef {object} PillSpot
 * @property {'row'|'dots'} mode
 * @property {1|-1} dir
 * @property {number} x
 * @property {number} rows
 * @property {number} maxWidth
 */

/**
 * A side's HUD row (`SideHud`): its ball tray then its condition chips, running from `x` in `dir` (the enemy's to
 * the right under its info boxes, or above them in a trainer battle, where the tray carries the trainer's name; the
 * player's to the left above theirs).
 *
 * @typedef {object} HudSpot
 * @property {number} x the row's start: its left edge for `dir` 1, its right edge for `dir` -1
 * @property {number} y top
 * @property {1|-1} dir
 * @property {number} height
 * @property {number} maxWidth
 * @property {number} side
 */

/**
 * @typedef {object} Rect
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {object} BattleLayout
 * @property {string} format
 * @property {{player: number, enemy: number}} slots
 * @property {{width: number, height: number}} screen the logical screen this layout fills
 * @property {number} bottomY top of the bottom row
 * @property {{scale: number, background: {x: number, y: number, scale: number}, player: {x: number, y: number, scaleX: number}, enemy: {x: number, y: number, scaleX: number}}} arena
 *   `background` is centred on its x/y
 * @property {Record<number, BattlerSpot>} battlers by battlerIndex
 * @property {Record<number, InfoSpot>} infos by battlerIndex
 * @property {Rect} message
 * @property {Rect} command
 * @property {Rect} moves
 * @property {Rect} moveInfo
 * @property {Rect} list item and option lists (top right)
 * @property {Rect} yesNo the YES/NO box (right, above the bottom row)
 * @property {Rect} back the BACK button (left, on the bottom row's top edge)
 * @property {Rect} ball the quick ball button (left, over the BACK button)
 * @property {Record<number, HudSpot>} huds by side: ball tray and condition chips
 * @property {{x: number, y: number, align: 'right'}} weather the weather chip (top right; the enemy's ability bar
 *   covers it while it shows)
 * @property {Rect} full the whole screen (party, bag)
 */

/**
 * The layout for a format.
 *
 * @param {string} format `single`, `double`, `triple`, `horde`, `boss`, `raid`, `sextuple` (others are laid
 *   out by their slot counts)
 * @param {{player: number, enemy: number}} slots active slots per side (the `battle:start` event's `layout`)
 * @param {{width: number, height: number}} [screen] the logical screen (`screenSize` for the FOV); 384×216 by default
 * @param {{trainer?: boolean}} [opts] `trainer`: an enemy trainer's battle; the enemy's HUD row (the trainer's name
 *   and ball tray) goes above its info boxes, which move down to make room
 * @returns {BattleLayout}
 */
export function battleLayout(format, slots, screen = DEFAULT_SCREEN, { trainer = false } = {}) {
  const W = Math.max(SCREEN_WIDTH, Math.round(screen?.width ?? SCREEN_WIDTH));
  const H = Math.max(SCREEN_HEIGHT, Math.round(screen?.height ?? SCREEN_HEIGHT));
  // How much bigger than the narrowest screen: the lines of Pokémon spread by it; the gap between the two lines, and
  // the sprites a crowded side shrinks, grow by its square root (so a wide view doesn't leave an empty middle).
  const k = Math.min(W / SCREEN_WIDTH, H / SCREEN_HEIGHT);
  const rootK = Math.sqrt(k);
  const bottomY = H - BOTTOM_HEIGHT;
  const counts = { player: Math.max(1, slots?.player ?? 1), enemy: Math.max(1, slots?.enemy ?? 1) };
  const bossSide = (format === 'boss' || format === 'raid') && counts.enemy === 1;
  const battlers = {};
  const infos = {};
  // Two columns of player boxes take more of the right side: the player's Pokémon step left to clear them.
  const playerX = PLAYER_BASE_X - (counts.player >= PLAYER_TWO_COLUMNS ? field(12, 0).x : 0);
  const playerY = bottomY - 8;
  const bases = {
    player: { x: Math.round(playerX * k + (W - SCREEN_WIDTH * k) / 2), y: playerY },
    enemy: {
      x: Math.round(W - (SCREEN_WIDTH - ENEMY_BASE.x) * k - (W - SCREEN_WIDTH * k) / 2),
      y: Math.round(playerY - (BOTTOM_Y - 8 - ENEMY_BASE.y) * rootK),
    },
  };

  for (const [side, key] of [[0, 'player'], [1, 'enemy']]) {
    const n = counts[key];
    const twoColumns = n >= (side === 0 ? PLAYER_TWO_COLUMNS : ENEMY_TWO_COLUMNS);
    const base = bases[key];
    // A full enemy line, and a player line beside two columns of boxes, are a little narrower.
    const offsets = spread(n, twoColumns || (side === 1 && n >= 6)).map(dx => Math.round(dx * k));
    const scale = side === 1 && bossSide ? (format === 'raid' ? 1.3 : 1.15)
      : Math.round(Math.min(1, spriteScale(n) * rootK) * 100) / 100;
    for (let slot = 0; slot < n; slot++) {
      const dx = offsets[slot];
      // Doubles: the left one stands back (PokeRogue's LEFT offset [-32, -8]). With 4+ a side, alternate
      // slots step back a little so the sprites don't sit on one line.
      const dy = (n === 2 && slot === 0) || (n >= 4 && slot % 2 === 1) ? (n === 2 ? -8 : -6) : 0;
      const battlerIndex = battlerIndexOf(side, slot);
      battlers[battlerIndex] = {
        x: base.x + dx,
        y: base.y + FOOT_DY + dy,
        scale,
        depth: (side === 0 ? 20 : 10) + (dy < 0 ? 0 : 1),
        side,
        slot,
      };
    }

    const variant = side === 1 && bossSide ? 'boss' : infoVariant(n, side);
    const size = INFO_SIZES[variant][key];
    // The player's 4+ boxes (under the enemy's base) and a 6v6 enemy's (above the player's) fill two columns, column
    // by column, so slot 0's box is in the left column like its Pokémon.
    const columns = twoColumns ? 2 : 1;
    const rows = Math.ceil(n / columns);
    const singleTop = side === 1 && n === 1 && variant === 'full' ? 22 : null;
    // A trainer's name and tray go above the enemy's boxes: they start low enough to leave the row its room.
    const top = side === 1 && trainer ? Math.max(singleTop ?? MARGIN, MARGIN + HUD_HEIGHT + 2) : singleTop;
    const boxes = stack(rows, size.height, top, side, bottomY);
    for (let slot = 0; slot < n; slot++) {
      // Singles and doubles sit in from the edge like PokeRogue's (enemy box from x 10, player box to x 310);
      // the second doubles box is staggered 10px outwards.
      const inset = variant === 'full' ? (n === 2 && slot === 1 ? MARGIN : MARGIN + 6 + (n === 2 ? 4 : 0)) : MARGIN;
      const column = Math.floor(slot / rows);
      const fromLeft = inset + column * (size.width + GAP);
      const fromRight = inset + (columns - 1 - column) * (size.width + GAP);
      infos[battlerIndexOf(side, slot)] = {
        x: side === 1 ? fromLeft : W - fromRight - size.width,
        y: boxes[slot % rows],
        width: size.width,
        height: size.height,
        variant,
        side,
        slot,
        pills: pillSpot(side, size, twoColumns),
      };
    }
  }

  // Each side's HUD row: the enemy's under its column of boxes (a trainer's above them), the player's above theirs.
  const sideBoxes = side => Object.values(infos).filter(s => s.side === side);
  const enemyBoxes = sideBoxes(1);
  const playerBoxes = sideBoxes(0);
  const huds = {
    1: { x: Math.min(...enemyBoxes.map(s => s.x)),
      y: trainer ? Math.min(...enemyBoxes.map(s => s.y)) - 2 - HUD_HEIGHT
        : Math.max(...enemyBoxes.map(s => s.y + s.height)) + 2,
      dir: 1, height: HUD_HEIGHT, maxWidth: HUD_MAX_WIDTH, side: 1 },
    0: { x: Math.max(...playerBoxes.map(s => s.x + s.width)), y: Math.min(...playerBoxes.map(s => s.y)) - 2 - HUD_HEIGHT,
      dir: -1, height: HUD_HEIGHT, maxWidth: HUD_MAX_WIDTH, side: 0 },
  };

  // The bases widen with their line of Pokémon (a single's line doesn't grow with the screen).
  const baseScaleX = n => (n >= 4 ? 1.35 : n === 3 ? 1.15 : 1) * (n > 1 ? Math.sqrt(k) : 1);
  return {
    format,
    slots: counts,
    screen: { width: W, height: H },
    bottomY,
    arena: {
      scale: ARENA_SCALE,
      background: { x: W / 2, y: H / 2, scale: Math.max(W / 512, H / 288) },
      player: { ...bases.player, scaleX: baseScaleX(counts.player) },
      enemy: { ...bases.enemy, scaleX: baseScaleX(counts.enemy) },
    },
    battlers,
    infos,
    message: { x: 0, y: bottomY, width: W, height: BOTTOM_HEIGHT },
    command: { x: W - COMMAND_WIDTH, y: bottomY, width: COMMAND_WIDTH, height: BOTTOM_HEIGHT },
    moves: { x: 0, y: bottomY, width: W - MOVE_INFO_WIDTH + 2, height: BOTTOM_HEIGHT },
    moveInfo: { x: W - MOVE_INFO_WIDTH, y: bottomY, width: MOVE_INFO_WIDTH, height: BOTTOM_HEIGHT },
    list: { x: W - 152, y: MARGIN, width: 148, height: bottomY - MARGIN * 2 },
    yesNo: { x: W - 58, y: bottomY - 48, width: 54, height: 44 },
    back: { x: MARGIN, y: bottomY - BACK_BUTTON.height - 1, ...BACK_BUTTON },
    ball: { x: MARGIN, y: bottomY - BACK_BUTTON.height - 2 - BALL_BUTTON.height, ...BALL_BUTTON },
    huds,
    weather: { x: W - MARGIN, y: MARGIN, align: 'right' },
    // One per side, against that side's screen edge (it slides in from there): the enemy's in the top-right
    // corner, clear of its info boxes on the left; the player's on the left above the message box.
    abilityBars: {
      0: { x: 0, y: bottomY - ABILITY_BAR.height - MARGIN, ...ABILITY_BAR, side: 0 },
      1: { x: W - ABILITY_BAR.width, y: MARGIN, ...ABILITY_BAR, side: 1 },
    },
    full: { x: 0, y: 0, width: W, height: H },
  };
}

/**
 * Info box variant for a side with n battlers. The player's boxes go smaller sooner (like PokeRogue's mini player
 * box in doubles): they stack up from the bottom windows and must stay under the enemy's Pokémon.
 *
 * @param {number} n
 * @param {0|1} [side=1]
 */
export function infoVariant(n, side = 1) {
  if (n === 1 || (n === 2 && side === 1)) return 'full';
  if (n === 2 || (n === 3 && side === 1)) return 'compact';
  return 'mini';
}

/**
 * Where a box's pills go: beside it on the field side (right of the enemy's, left of the player's), as many rows as
 * fit its height; a box in two columns has the other column on that side, so it shows dots.
 */
function pillSpot(side, size, twoColumns) {
  const dir = side === 1 ? 1 : -1;
  return {
    mode: twoColumns ? 'dots' : 'row',
    dir,
    x: dir === 1 ? size.width + 2 : -2,
    rows: Math.max(1, Math.floor((size.height + PILL.gap) / (PILL.height + PILL.gap))),
    maxWidth: PILL.maxWidth,
  };
}

/** Sprite scale for a side with n battlers. */
export function spriteScale(n) {
  if (n <= 2) return 1;
  if (n === 3) return 0.85;
  if (n <= 5) return 0.72;
  return 0.62;
}

/** Horizontal offsets from the base centre, slot 0 first (leftmost on the player's side). */
function spread(n, narrow) {
  if (n === 1) return [0];
  const wide = narrow ? 120 : 132;
  const width = Math.round((n === 2 ? 64 : n === 3 ? 88 : wide) * FIELD_SCALE);
  const step = width / (n - 1);
  return Array.from({ length: n }, (_, i) => Math.round(-width / 2 + i * step));
}

/**
 * Top y of each box in a column: the enemy column hangs from the top, the player column sits on the
 * bottom windows.
 */
function stack(n, height, singleTop, side, bottomY) {
  if (side === 1) {
    const top = singleTop ?? MARGIN;
    return Array.from({ length: n }, (_, i) => top + i * (height + GAP));
  }
  const bottom = bottomY - 2 - (n === 1 ? 4 : 0);
  const top = bottom - n * height - (n - 1) * GAP;
  return Array.from({ length: n }, (_, i) => top + i * (height + GAP));
}

/**
 * Info box spots with the gaps closed: in a multi-battle (2+ a side) the boxes of the battlers still on the field
 * close up when one faints and isn't replaced. The enemy's column keeps its top rows, the player's its bottom
 * rows (next to the bottom windows).
 *
 * @param {BattleLayout} layout
 * @param {number[]} active battlerIndexes whose boxes are shown
 * @returns {Record<number, InfoSpot>} a spot for each active battlerIndex
 */
export function compactInfos(layout, active) {
  const out = {};
  for (const [side, key] of [[0, 'player'], [1, 'enemy']]) {
    const n = layout.slots[key];
    const spots = Array.from({ length: n }, (_, slot) => layout.infos[battlerIndexOf(side, slot)]);
    const shown = active.map(bi => layout.infos[bi]).filter(s => s?.side === side).sort((a, b) => a.slot - b.slot);
    const first = n < 2 ? null : side === 1 ? 0 : n - shown.length;
    shown.forEach((spot, i) => {
      const at = first === null ? spot : spots[first + i];
      out[battlerIndexOf(side, spot.slot)] = { ...spot, x: at.x, y: at.y };
    });
  }
  return out;
}

/**
 * Whether two rects overlap (touching edges don't count).
 *
 * @param {Rect} a
 * @param {Rect} b
 */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
