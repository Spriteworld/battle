import { textStyle, shadowOffset, addText, setTextStyle, inkBounds, inkWidth, capsInk, capsCentreY } from './UiText.js';
import { getTheme } from './themes.js';
import { TEXT_RESOLUTION as R } from './screen.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const theme = (font) => ({ ...getTheme('dark'), font });

describe('textStyle', () => {
  test('draws the font at scale × the nominal size', () => {
    const t = theme({ family: 'F', size: 16, lineHeight: 16, scale: 0.5, lineBox: 1 });
    expect(textStyle(t, 'message').fontSize).toBe(`${8 * R}px`);
    expect(textStyle(t, 'message', { size: 12 }).fontSize).toBe(`${6 * R}px`);
  });

  test('line spacing makes the line pitch scale with the nominal size', () => {
    const t = theme({ family: 'F', size: 16, lineHeight: 15, scale: 0.625, lineBox: 1.25 });
    // size 16: 10px font, 12.5px line box, pitch 15 → 2.5px extra.
    expect(textStyle(t, 'message').lineSpacing).toBe(Math.round(2.5 * R));
    // size 8: 5px font, 6.25px line box, pitch 7.5 → 1.25px extra.
    expect(textStyle(t, 'message', { size: 8 }).lineSpacing).toBe(Math.round(1.25 * R));
  });

  test('scale and lineBox default to 1 and 1.2', () => {
    const t = theme({ family: 'F', size: 10, lineHeight: 12 });
    expect(textStyle(t).fontSize).toBe(`${10 * R}px`);
    expect(textStyle(t).lineSpacing).toBe(0);
  });

  test('wrap widths are in logical px', () => {
    expect(textStyle(getTheme('light'), 'message', { wrap: 100 }).wordWrap.width).toBe(100 * R);
  });
});

describe('shadowOffset', () => {
  test('is one font pixel of a pixel font at every size', () => {
    const t = theme({ family: 'F', size: 16, lineHeight: 15, scale: 0.625, lineBox: 1.25, pixelsPerEm: 8 });
    // size 16: a 10px font, so a font pixel is 1.25 logical px; size 8: 5px, 0.625 logical px.
    expect(shadowOffset(t)).toBe(Math.round(1.25 * R));
    expect(shadowOffset(t, 8)).toBe(Math.round(0.625 * R));
    expect(shadowOffset(t, 8)).toBeLessThan(shadowOffset(t, 16));
  });

  test('is one logical pixel when the font has no pixel grid', () => {
    expect(shadowOffset(theme({ family: 'F', size: 16, lineHeight: 16 }), 8)).toBe(R);
  });
});

describe('addText', () => {
  test('adds scaled-down text with the style and shadow, and remembers its style', () => {
    const { scene, displayList } = fakeScene();
    const t = theme({ family: 'F', size: 16, lineHeight: 16, pixelsPerEm: 8 });
    const text = addText(scene, 4, 5, 'Hi', t, 'message', { size: 8 });
    expect(displayList).toContain(text);
    expect([text.x, text.y, text.text, text.scaleX]).toEqual([4, 5, 'Hi', 1 / R]);
    expect(text.style.fontSize).toBe(`${8 * R}px`);
    const d = shadowOffset(t, 8);
    expect(text.shadow).toEqual([d, d, t.text.message.shadow, 0, false, true]);
    expect(text.getData('uiStyle')).toEqual({ styleName: 'message', opts: { size: 8 } });
  });

  test('add: false builds it off the display list; a style without a shadow clears it', () => {
    const { scene, displayList } = fakeScene();
    const t = { ...getTheme('dark'), text: { window: { color: '#fff' } } };
    const text = addText(scene, 0, 0, 'x', t, 'nope', { add: false });
    expect(displayList).toHaveLength(0);
    expect(text.style.color).toBe('#fff');
    expect(text.shadow).toEqual([0, 0, 'transparent', 0, false, false]);
  });
});

describe('setTextStyle', () => {
  test('switches the style name, keeping the size it was made with', () => {
    const { scene } = fakeScene();
    const t = getTheme('light');
    const text = addText(scene, 0, 0, 'x', t, 'window', { size: 10 });
    setTextStyle(text, t, 'windowDim');
    expect(text.style.color).toBe(t.text.windowDim.color);
    expect(text.getData('uiStyle')).toEqual({ styleName: 'windowDim', opts: { size: 10 } });
  });

  test('another theme keeps the style name; untracked text is treated as window', () => {
    const { scene } = fakeScene();
    const dark = getTheme('dark');
    const text = addText(scene, 0, 0, 'x', getTheme('light'), 'info');
    setTextStyle(text, dark);
    expect(text.style.fontFamily).toBe(dark.font.family);
    expect(text.getData('uiStyle').styleName).toBe('info');
    const plain = scene.add.text(0, 0, 'y', {});
    setTextStyle(plain, dark);
    expect(plain.getData('uiStyle')).toEqual({ styleName: 'window', opts: {} });
  });
});

describe('inkBounds', () => {
  /** A text whose canvas is `w`×`h` rendered px, with pixels drawn on `rows`, at 1/R scale. */
  const fakeText = (w, h, rows) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (const y of rows) data[(y * w + 1) * 4 + 3] = 255;
    return { canvas: { width: w, height: h }, context: { getImageData: () => ({ data }) }, scaleY: 1 / R };
  };

  test('the first and last drawn rows, in logical px', () => {
    expect(inkBounds(fakeText(4, 10 * R, [3 * R, 5 * R, 8 * R - 1]))).toEqual({ top: 3, bottom: 8 });
  });

  test('null when nothing is drawn or the canvas cannot be read', () => {
    expect(inkBounds(fakeText(4, 8, []))).toBeNull();
    expect(inkBounds({ canvas: { width: 4, height: 4 }, context: { getImageData: () => { throw new Error('x'); } } }))
      .toBeNull();
  });
});

describe('inkWidth', () => {
  test('the display width less the shadow room padded on the right', () => {
    expect(inkWidth({ displayWidth: 26 + 1 / 3, padding: { right: R }, scaleX: 1 / R })).toBeCloseTo(25 + 1 / 3);
  });

  test('the display width when there is no padding', () => {
    expect(inkWidth({ displayWidth: 12, scaleX: 1 / R })).toBe(12);
  });
});

describe('capsInk', () => {
  test('null on a canvas that cannot be read, and not remembered', () => {
    const { scene } = fakeScene();
    const t = getTheme('dark');
    expect(capsInk(scene, t, 'pill', 8)).toBeNull();
    expect(capsInk(scene, t, 'pill', 8)).toBeNull();
  });

  test('measured in a fallback font, it is measured again once the font is there', () => {
    const t = { ...getTheme('dark'), font: { family: 'LateFont' } };
    let row = 1;
    const make = () => {
      const { scene } = fakeScene();
      const text = scene.make.text;
      scene.make.text = (...args) => {
        const made = text(...args);
        const data = new Uint8ClampedArray(4 * 40 * 4);
        data[row * 4 * 4 + 3] = 255;
        return Object.assign(made, { canvas: { width: 4, height: 40 }, context: { getImageData: () => ({ data }) }, scaleY: 1 });
      };
      return scene;
    };
    let loaded = false;
    global.document = { fonts: { check: () => loaded } };
    try {
      const top = () => Math.round(capsInk(make(), t, 'pill', 8)?.top * R);
      expect(top()).toBe(1);
      row = 5;
      expect(top()).toBe(5);
      loaded = true;
      expect(top()).toBe(5);
      row = 9; // now it is kept
      expect(top()).toBe(5);
    } finally {
      delete global.document;
    }
  });
});

describe('capsCentreY', () => {
  test('puts the capitals\' ink in the middle of the box', () => {
    // Ink 1.8 … 7 (5.2 tall) in an 8px box: 1.4 above and below, so the text's top goes 0.4 above the box's.
    expect(capsCentreY({ top: 1.8, bottom: 7 }, 8, -1)).toBeCloseTo(-0.4);
    expect(capsCentreY({ top: 0, bottom: 4 }, 8, -1)).toBe(2);
  });

  test('the fallback when the ink is unknown', () => {
    expect(capsCentreY(null, 8, -1)).toBe(-1);
  });
});
