import { PARTY_ART, cardRole, cardTheme, hasPartyArt, loadPartyArt, summaryTheme } from './partyArt.js';
import { groundArea, groundWindow } from './ground.js';
import MonCard from './MonCard.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';
import { monView } from './testMons.testUtil.js';

const theme = getTheme('dark');
const without = () => fakeScene({ textures: key => !key.startsWith('party-') }).scene;

describe('partyArt', () => {
  test('without the pictures the player\'s theme is used as it is', () => {
    const scene = without();
    expect(hasPartyArt(scene)).toBe(false);
    expect(cardTheme(scene, theme)).toBe(theme);
    expect(summaryTheme(scene, theme, 'info')).toBe(theme);
    expect(groundWindow(scene, theme, { x: 0, y: 0, width: 10, height: 10 })).toBeNull();
  });

  test('with them the cards and each page have their windows, made once, and menus stay the player\'s', () => {
    const { scene } = fakeScene();
    const look = cardTheme(scene, theme);
    expect(look.windows.card.key).toBe('party-card');
    expect(look.windows.default).toEqual(theme.windows.default);
    expect(cardTheme(scene, theme)).toBe(look);
    expect(['info', 'stats', 'moves'].map(p => summaryTheme(scene, theme, p).windows.page.key))
      .toEqual(['party-page_info', 'party-page_stats', 'party-page_moves']);
  });

  test('the summary is tinted under a dark theme, with its light words, and as FireRed has it under a light one', () => {
    const { scene } = fakeScene();
    const light = getTheme('light');
    for (const page of ['info', 'stats', 'moves']) {
      const dark = summaryTheme(scene, theme, page);
      for (const role of ['backdrop', 'side', 'portrait', 'page', 'field']) {
        expect(dark.windows[role].tint).toBeDefined();
        expect(summaryTheme(scene, light, page).windows[role].tint).toBeUndefined();
      }
      expect(dark.text.window).toEqual(theme.text.window);
      expect(summaryTheme(scene, light, page).text.window.color).toBe('#626262');
    }
  });

  test('the cards and the ground are tinted under a dark theme only, the cursor\'s card less', () => {
    const { scene } = fakeScene();
    const { windows } = cardTheme(scene, theme);
    expect(windows.ground.tint).toBeDefined();
    expect(windows.cardSelected.tint).toBeGreaterThan(windows.card.tint);
    expect(windows.hpBar.tint).toBeUndefined();
    for (const style of Object.values(cardTheme(scene, getTheme('light')).windows)) expect(style.tint).toBeUndefined();
  });

  test('cardRole names a window for every state of a card', () => {
    const { windows } = cardTheme(fakeScene().scene, theme);
    for (const swapFrom of [false, true]) for (const fainted of [false, true]) for (const selected of [false, true]) {
      expect(windows[cardRole({ swapFrom, fainted, selected })]).toBeDefined();
    }
    expect(cardRole({ fainted: true, swapFrom: true })).toBe('cardSwitching');
  });

  test('loadPartyArt says when they are already in', () => {
    expect(loadPartyArt(fakeScene().scene)).toBe(true);
    expect(PARTY_ART.length).toBe(new Set(PARTY_ART.map(t => t.key)).size);
  });
});

describe('MonCard with FireRed\'s look', () => {
  test('its panel follows the state, with the ball open on the cursor\'s card', () => {
    const { scene } = fakeScene();
    const card = new MonCard(scene, { x: 0, y: 0, width: 150, height: 42 }, { theme: cardTheme(scene, theme) });
    card.setMon(monView());
    expect([card._window._role, card._ball.texture.key]).toEqual(['card', 'party-ball']);
    card.setMon(monView(), { selected: true });
    expect([card._window._role, card._ball.texture.key]).toEqual(['cardSelected', 'party-ball_open']);
    card.setMon(monView(0, { hp: 0 }), { selected: true });
    expect(card._window._role).toBe('cardFaintedSelected');
  });
});

describe('groundArea', () => {
  test('covers the screen over a shade, else the rect and its bleed', () => {
    const screen = { width: 384, height: 216 };
    const rect = { x: 10, y: 10, width: 100, height: 50 };
    expect(groundArea({ shade: true, screen, rect })).toEqual({ x: 0, y: 0, width: 384, height: 216 });
    expect(groundArea({ shade: false, screen, rect, bleed: 4 })).toEqual({ x: 6, y: 6, width: 108, height: 58 });
  });
});
