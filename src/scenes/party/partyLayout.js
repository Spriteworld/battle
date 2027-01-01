/**
 * Where the party screen and the summary put everything inside a rect (logical px): the battle passes its
 * 384×216 screen (or a wider FOV screen's centred panel), character a 392×292 rect drawn at scale 2. Pure.
 */

/** The prompt window's height and the gaps around the cards. */
export const PARTY_METRICS = Object.freeze({ messageHeight: 26, pad: 4, gap: 2, menuWidth: 72, menuRow: 14, promptSize: 12 });

/**
 * @typedef {{x: number, y: number, width: number, height: number}} Rect
 */

/**
 * Six cards down the whole of a rect.
 *
 * @param {Rect} rect
 * @returns {Rect[]}
 */
export function cardColumn({ x, y, width, height }) {
  const { gap } = PARTY_METRICS;
  const cardHeight = Math.floor((height - gap * 5) / 6);
  // The column is as tall as the rect: the pixels whole card heights leave over widen the first gaps by 1 each.
  const spare = height - gap * 5 - cardHeight * 6;
  return Array.from({ length: 6 }, (_, i) => ({
    x, y: y + i * (cardHeight + gap) + Math.min(i, spare), width, height: cardHeight,
  }));
}

/**
 * The party screen's parts.
 *
 * @param {Rect} rect
 * @param {{menuItems?: number, menuWidth?: number}} [opts] menuItems: rows in the action sub-menu
 * @returns {{rect: Rect, cards: Rect[], pane: Rect, message: Rect, menu: Rect, cardSize: {width: number, height: number}}}
 */
export function partyLayout(rect, { menuItems = 3, menuWidth = PARTY_METRICS.menuWidth } = {}) {
  const { messageHeight, pad, menuRow } = PARTY_METRICS;
  const listWidth = Math.round(Math.max(132, Math.min(200, rect.width * 0.4)));
  const top = rect.y + pad;
  const bottom = rect.y + rect.height - messageHeight - pad;
  const cards = cardColumn({ x: rect.x + pad, y: top, width: listWidth, height: bottom - top });
  const paneX = rect.x + pad + listWidth + pad;
  const pane = { x: paneX, y: top, width: rect.x + rect.width - pad - paneX, height: bottom - top };
  const message = { x: rect.x, y: rect.y + rect.height - messageHeight, width: rect.width, height: messageHeight };
  const menuHeight = menuItems * menuRow + 10;
  const menu = { x: rect.x + rect.width - menuWidth - 2, y: rect.y + rect.height - menuHeight - 2, width: menuWidth, height: menuHeight };
  return { rect, cards, pane, message, menu, cardSize: { width: listWidth, height: cards[0].height } };
}

/** How much larger than its box a card's icon art aims to be (MonCard's `iconScale` rounds it to whole canvas pixels per icon pixel). */
export const ICON_ART_SCALE = 1.35;

/** The widest level a card makes room for: its level text is left-aligned in a slot this wide, so the type icons stay put. */
export const LEVEL_SLOT_TEXT = 'Lv100';

/**
 * Inside a party card: the icon box (`art`: the drawn icon's size), the shiny ★ in its top-left corner, then the unit frame's name / level line, HP bar and numbers, status badge.
 * Laid out like the player's full info box (`infoLayout('full', 0, …)`), shifted right of the icon.
 * Each row has a centre line its texts, icons and bar are centred on: `head` (name, gender, type icons, level) and
 * `barRow` (status badge, HP label, HP bar). `level.right` is where the level slot (`LEVEL_SLOT_TEXT` wide) ends.
 *
 * @param {number} width
 * @param {number} height
 */
export function cardLayout(width, height) {
  const icon = Math.max(16, Math.min(32, height - 4));
  // The icon art (68×56, with clear margins) is drawn larger than its box, so a small Pokémon still reads.
  const art = Math.round(icon * ICON_ART_SCALE);
  const iconX = Math.round(Math.max(3 + icon / 2, art / 2 + 1));
  const left = Math.max(icon + 6, Math.ceil(iconX + art / 2));
  const tall = height >= 36;
  const nameSize = tall ? 12 : 10;
  const barWidth = Math.max(32, Math.min(64, width - left - 34));
  const barY = tall ? Math.round(height / 2) + 1 : height - 9;
  const barHeight = tall ? 4 : 3;
  // Images draw at whole logical pixels: the type icons' top is whole, and the head line is their middle.
  const typeSize = tall ? 9 : 8;
  const typeY = tall ? 6 : 3;
  const head = typeY + typeSize / 2;
  const barRow = barY + barHeight / 2;
  return {
    icon: { x: iconX, y: Math.round(height / 2), size: icon, art },
    shiny: { x: 3, y: 2, size: tall ? 10 : 8 },
    nameSize, levelSize: tall ? 10 : 9,
    head, barRow,
    name: { x: left },
    level: { right: width - 6 },
    bar: { x: width - 6 - barWidth, y: barY, width: barWidth, height: barHeight },
    hpLabel: { x: width - 6 - barWidth - 11 },
    hpText: tall ? { x: width - 6, y: barY + 5 } : null,
    // drawStatusBadge draws the badge at y + 1, BADGE.height (8) tall.
    status: { x: left, y: barRow - 5 },
    // The mark's badge, under the status badge and beside the HP numbers.
    mark: tall ? { x: left, y: barRow + 5 } : null,
    types: { size: typeSize, gap: 1, y: typeY },
  };
}

/**
 * The summary's parts, in the party list's frame so the two screens line up: the left column (sprite, name, level,
 * types) where the cards' column is, the page's window (tab bar and page) where the detail pane is, and the hint in
 * the prompt's message box. The tab bar and page sit inside the page window's `inner` area (theme padding), so
 * `SummaryScreen` places them.
 *
 * @param {Rect} rect
 */
export function summaryLayout(rect) {
  const P = partyLayout(rect);
  const side = { x: P.cards[0].x, y: P.pane.y, width: P.cardSize.width, height: P.pane.height };
  const sprite = Math.min(side.width - 16, Math.round(side.height * 0.5), 96);
  return { rect, side, panel: P.pane, message: P.message, tabHeight: 16, sprite };
}
