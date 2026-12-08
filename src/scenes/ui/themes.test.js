import {
  getTheme, themeKeys, resolveTheme, registerTheme, skinWindow, windowStyle, windowPadding, themeTextures,
  hpColor, themeForGeneration, DEFAULT_THEME, infoSelectedFill,
} from './themes.js';

const TEXT_STYLES = ['message', 'window', 'windowDim', 'windowSelected', 'info', 'infoDim', 'title'];
const COLORS = ['hpHigh', 'hpMid', 'hpLow', 'hpBack', 'exp', 'expBack', 'bar', 'segment', 'highlight', 'infoSelected', 'shade'];

describe('themes', () => {
  test('the built-in themes are dark and light', () => {
    expect(themeKeys().slice(0, 2)).toEqual(['dark', 'light']);
    expect(DEFAULT_THEME).toBe('dark');
  });

  test.each(['dark', 'light'])('%s is complete', (key) => {
    const theme = getTheme(key);
    expect(theme.font.family).toBeTruthy();
    for (const name of TEXT_STYLES) expect(theme.text[name].color).toMatch(/^#[0-9a-f]{6}$/i);
    for (const name of COLORS) expect(typeof theme.colors[name]).toBe('number');
    expect(theme.windows.default.kind).toBe('frame');
    for (const style of Object.values(theme.windows)) {
      if (style.kind === 'skin') expect(style.fallback?.kind).toBe('frame');
    }
  });

  test('resolveTheme: default, auto, key, unknown', () => {
    expect(resolveTheme().key).toBe(DEFAULT_THEME);
    expect(resolveTheme('auto', { generation: 1 }).key).toBe('light');
    expect(resolveTheme('light').key).toBe('light');
    expect(() => resolveTheme('nope')).toThrow(/Unknown battle UI theme "nope"/);
  });

  test('themeForGeneration is light for every generation', () => {
    expect(themeForGeneration(1)).toBe('light');
    expect(themeForGeneration(7)).toBe('light');
    expect(themeForGeneration(undefined)).toBe('light');
  });

  test('an object extends a theme and overrides parts of it', () => {
    const theme = resolveTheme({ extends: 'light', colors: { hpHigh: 0x123456 }, cursor: { char: '>' } });
    expect(theme.colors.hpHigh).toBe(0x123456);
    expect(theme.colors.hpLow).toBe(getTheme('light').colors.hpLow);
    expect(theme.cursor).toEqual({ char: '>', color: getTheme('light').cursor.color });
    expect(getTheme('light').colors.hpHigh).not.toBe(0x123456);
  });

  test('windowSkin takes a character windowSkins.json entry for the message window', () => {
    const skin = { key: 'pl_3', file: 'speech_pl_3.png', leftWidth: 24, rightWidth: 44, topHeight: 10,
      bottomHeight: 10, textColor: '#181818' };
    const theme = resolveTheme({ extends: 'light', windowSkin: skin });
    expect(windowStyle(theme, 'message')).toMatchObject({ kind: 'skin', key: 'win_pl_3',
      url: 'ui/windows/speech_pl_3.png', leftWidth: 24, rightWidth: 44 });
    expect(windowStyle(theme, 'message').fallback.kind).toBe('frame');
    expect(theme.text.message).toEqual({ color: '#181818', shadow: null });
    expect(themeTextures(theme)).toEqual([{ key: 'win_pl_3', url: 'ui/windows/speech_pl_3.png' }]);
  });

  test('registerTheme with extends', () => {
    const theme = registerTheme({ key: 'test-red', extends: 'dark', colors: { hpHigh: 0xff0000 } });
    expect(themeKeys()).toContain('test-red');
    expect(theme.colors.hpHigh).toBe(0xff0000);
    expect(theme.text.message).toEqual(getTheme('dark').text.message);
  });

  test('windowStyle falls back to info, then default', () => {
    const light = getTheme('light');
    expect(windowStyle(light, 'infoEnemy')).toBe(light.windows.info);
    expect(windowStyle(light, 'menu')).toBe(light.windows.default);
  });

  test('windowPadding: explicit, from slices, from borders', () => {
    expect(windowPadding({ kind: 'frame', padding: { x: 3, y: 2 } })).toEqual({ x: 3, y: 2 });
    expect(windowPadding(skinWindow({ key: 'a', file: 'a.png', leftWidth: 20, rightWidth: 10, topHeight: 8,
      bottomHeight: 8 }))).toEqual({ x: 8, y: 3 });
    expect(windowPadding({ kind: 'frame', fill: 0, borders: [{ color: 0, width: 2 }] })).toEqual({ x: 6, y: 4 });
  });

  test('skinWindow passes a skin\'s margin and padding through', () => {
    const style = skinWindow({ key: 'b', file: 'b.png', leftWidth: 8, rightWidth: 8, topHeight: 8, bottomHeight: 8,
      margin: { x: 2, y: 6 }, padding: { x: 17, y: 8 } });
    expect(style.margin).toEqual({ x: 2, y: 6 });
    expect(windowPadding(style)).toEqual({ x: 17, y: 8 });
    expect(skinWindow({ key: 'c', file: 'c.png', leftWidth: 8, rightWidth: 8, topHeight: 8, bottomHeight: 8 }))
      .not.toHaveProperty('margin');
  });

  test('the Emerald message skin keeps text inside its visible frame', () => {
    // speech_em.png: a 1/3 px transparent rim, then a 7 px side and 3 px top border.
    const em = getTheme('light').windows.message;
    expect(em.margin).toEqual({ x: 1, y: 3 });
    expect(windowPadding(em).x).toBeGreaterThanOrEqual(7);
    expect(windowPadding(em).y).toBeGreaterThanOrEqual(3);
  });

  test('hpColor uses the 1/2 and 1/5 thresholds', () => {
    const t = getTheme('dark');
    expect(hpColor(t, 0.51)).toBe(t.colors.hpHigh);
    expect(hpColor(t, 0.5)).toBe(t.colors.hpMid);
    expect(hpColor(t, 0.2)).toBe(t.colors.hpLow);
  });
});

describe('infoSelectedFill', () => {
  test('fills inside the info frame\'s borders with the theme\'s infoSelected colour', () => {
    const light = getTheme('light');
    expect(infoSelectedFill(light, 'infoPlayer')).toEqual({ color: light.colors.infoSelected, inset: 2, radius: 1 });
  });

  test('falls back to the highlight colour', () => {
    const t = { ...getTheme('light'), colors: { ...getTheme('light').colors, infoSelected: undefined } };
    expect(infoSelectedFill(t, 'infoEnemy').color).toBe(t.colors.highlight);
  });
});
