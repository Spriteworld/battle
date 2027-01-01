import { darkPictures, isDarkTheme, tinted } from './darkPictures.js';

const theme = color => ({ text: { window: { color } } });

describe('isDarkTheme', () => {
  test.each([['#f8f8f8', true], ['#484848', false]])('window text %s: %s', (color, dark) => {
    expect(isDarkTheme(theme(color))).toBe(dark);
  });

  test('a theme without window text is light', () => {
    expect(isDarkTheme(undefined)).toBe(false);
    expect(isDarkTheme({})).toBe(false);
  });
});

describe('tinted', () => {
  test('white takes the tint, black stays', () => {
    expect(tinted(0xffffff, 0x4a5272)).toBe(0x4a5272);
    expect(tinted(0x000000, 0x4a5272)).toBe(0);
    expect(tinted(0xff8000, 0x804020)).toBe(0x802000);
  });
});

describe('darkPictures', () => {
  test('only where pictures can be tinted: not on a canvas renderer', () => {
    const scene = type => ({ sys: { renderer: { type } } });
    expect(darkPictures(scene(2), theme('#f8f8f8'))).toBe(true);
    expect(darkPictures(scene(1), theme('#f8f8f8'))).toBe(false);
    expect(darkPictures(scene(2), theme('#484848'))).toBe(false);
  });
});
