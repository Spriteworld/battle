import { partyLayout, cardColumn, cardLayout, summaryLayout, ICON_ART_SCALE } from './partyLayout.js';

const inside = (r, outer) => r.x >= outer.x && r.y >= outer.y && r.x + r.width <= outer.x + outer.width
  && r.y + r.height <= outer.y + outer.height;

describe('partyLayout', () => {
  test.each([
    ['battle', { x: 0, y: 0, width: 384, height: 216 }],
    ['character', { x: 0, y: 0, width: 400, height: 300 }],
  ])('keeps six cards, the pane, prompt and sub-menu inside the %s rect', (_, rect) => {
    const L = partyLayout(rect);
    expect(L.cards).toHaveLength(6);
    for (const r of [...L.cards, L.pane, L.message, L.menu]) expect(inside(r, rect)).toBe(true);
    for (let i = 1; i < 6; i++) expect(L.cards[i].y).toBeGreaterThanOrEqual(L.cards[i - 1].y + L.cards[i - 1].height);
    expect(L.pane.x).toBeGreaterThanOrEqual(L.cards[0].x + L.cards[0].width);
    expect(L.cards[5].y + L.cards[5].height).toBeLessThanOrEqual(L.message.y);
    // The cards' column is as tall as the pane.
    expect(L.cards[0].y).toBe(L.pane.y);
    expect(L.cards[5].y + L.cards[5].height).toBe(L.pane.y + L.pane.height);
  });

  test('the sub-menu grows with its items', () => {
    const rect = { x: 0, y: 0, width: 384, height: 216 };
    expect(partyLayout(rect, { menuItems: 4 }).menu.height).toBeGreaterThan(partyLayout(rect).menu.height);
  });
});

test('cardColumn: six cards fill the rect from top to bottom', () => {
  const rect = { x: 3, y: 5, width: 160, height: 257 };
  const cards = cardColumn(rect);
  expect(cards).toHaveLength(6);
  expect(cards[0]).toMatchObject({ x: 3, y: 5, width: 160 });
  expect(cards[5].y + cards[5].height).toBe(rect.y + rect.height);
  for (let i = 1; i < 6; i++) expect(cards[i].y).toBeGreaterThan(cards[i - 1].y + cards[i - 1].height);
});

describe('cardLayout', () => {
  test('a short card has no HP numbers; a tall one has', () => {
    expect(cardLayout(150, 28).hpText).toBeFalsy();
    expect(cardLayout(160, 42).hpText).toBeTruthy();
  });

  test('a tall card has room for the mark under the status badge; a short one has none', () => {
    const L = cardLayout(160, 42);
    expect(L.mark.x).toBe(L.status.x);
    expect(L.mark.y + 1).toBeGreaterThan(L.status.y + 1 + 8);
    expect(L.mark.y + 1 + 8).toBeLessThan(42 - 2);
    expect(cardLayout(150, 28).mark).toBeNull();
  });

  test('the icon art is drawn larger than its box but stays on the card, and the text starts right of it', () => {
    for (const [w, h] of [[154, 28], [160, 42]]) {
      const L = cardLayout(w, h);
      expect(L.icon.art).toBe(Math.round(L.icon.size * ICON_ART_SCALE));
      expect(L.icon.art).toBeGreaterThan(L.icon.size);
      expect(L.icon.x - L.icon.art / 2).toBeGreaterThanOrEqual(0);
      expect(L.name.x).toBeGreaterThanOrEqual(L.icon.x + L.icon.art / 2);
      expect(L.icon.art * 56 / 68).toBeLessThanOrEqual(h); // the 68×56 icons fit the card's height
      expect(L.bar.x).toBeGreaterThan(L.name.x);
    }
  });
});

describe('summaryLayout', () => {
  test('side column, page window and message box fit the rect', () => {
    const rect = { x: 10, y: 5, width: 384, height: 216 };
    const L = summaryLayout(rect);
    for (const r of [L.side, L.panel, L.message]) expect(inside(r, rect)).toBe(true);
    expect(L.panel.x).toBeGreaterThanOrEqual(L.side.x + L.side.width);
    expect(L.sprite).toBeGreaterThan(0);
  });

  test.each([
    ['battle', { x: 0, y: 0, width: 384, height: 216 }],
    ['character', { x: 0, y: 0, width: 400, height: 300 }],
  ])('uses the party list\'s frame in the %s rect: column, pane and message box line up', (_, rect) => {
    const P = partyLayout(rect);
    const L = summaryLayout(rect);
    expect(L.side).toEqual({ x: P.cards[0].x, y: P.pane.y, width: P.cardSize.width, height: P.pane.height });
    expect(L.panel).toEqual(P.pane);
    expect(L.message).toEqual(P.message);
  });
});
