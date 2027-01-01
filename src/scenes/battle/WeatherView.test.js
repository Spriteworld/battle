import WeatherView, { ensureFxTextures } from './WeatherView.js';
import { battleLayout } from './layout.js';
import { WEATHER_FX, FX_TEXTURES } from './fieldFx.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const dark = getTheme('dark');
const single = battleLayout('single', { player: 1, enemy: 1 });

function make(opts) {
  const fake = fakeScene(opts);
  const weather = new WeatherView(fake.scene, single, { theme: dark });
  return { ...fake, weather };
}

describe('ensureFxTextures', () => {
  test('makes each missing texture once', () => {
    const made = [];
    const { scene } = fakeScene({ textures: key => key === 'fx-rain' });
    const realMake = scene.make.graphics;
    scene.make.graphics = (...a) => {
      const g = realMake(...a);
      const gen = g.generateTexture.bind(g);
      g.generateTexture = (key, w, h) => { made.push(key); return gen(key, w, h); };
      return g;
    };
    ensureFxTextures(scene);
    expect(made).toEqual(Object.keys(FX_TEXTURES).filter(k => k !== 'fx-rain'));
  });
});

describe('WeatherView', () => {
  test('starts clear: no tint, no particles, no chip', () => {
    const { weather } = make();
    expect(weather.tint.fillAlpha).toBe(0);
    expect(weather.tint.depth).toBe(40);
    expect(weather.emitter).toBeNull();
    expect(weather.chip.visible).toBe(false);
  });

  test('rain: tint, falling particles over the field, a chip with the turns at the top right', () => {
    const { weather } = make();
    weather.set('RAIN', 5);
    expect([weather.tint.fillColor, weather.tint.fillAlpha]).toEqual([WEATHER_FX.RAIN.tint.color, WEATHER_FX.RAIN.tint.alpha]);
    expect(weather.emitter.texture.key).toBe('fx-rain');
    expect(weather.emitter.depth).toBe(41);
    // Nothing falls in the bands around the logical screen.
    const { x, y, width, height } = single.full;
    expect(weather.emitter.mask).toBe(weather.mask);
    expect(weather.maskShape.commands).toContainEqual(['fillRect', x, y, width, height]);
    expect(weather.chip.visible).toBe(true);
    expect(weather.chip.desc.label).toMatch(/5$/);
    expect(weather.chip.x + weather.chip.pillWidth).toBe(single.weather.x);
    expect(weather.chip.y).toBe(single.weather.y);
  });

  test('the same weather keeps its emitter; only the count changes', () => {
    const { weather } = make();
    weather.set('SANDSTORM', 5);
    const e = weather.emitter;
    weather.set('SANDSTORM', 4);
    expect(weather.emitter).toBe(e);
    expect(weather.chip.desc.label).toMatch(/4$/);
    weather.set('SANDSTORM', null);
    expect(weather.chip.desc.label).not.toMatch(/\d/);
  });

  test('a change swaps the effect; NONE and null clear it', () => {
    const { weather } = make();
    weather.set('HAIL', 5);
    const hail = weather.emitter;
    weather.set('SUN', 5);
    expect(hail.destroyed).toBe(true);
    expect(weather.emitter.texture.key).toBe('fx-glint');
    weather.set('NONE');
    expect([weather.weather, weather.emitter, weather.tint.fillAlpha, weather.chip.visible]).toEqual([null, null, 0, false]);
    weather.set('RAIN');
    weather.set(null);
    expect(weather.weather).toBeNull();
  });

  test('every data weather has an effect', () => {
    const { weather } = make();
    for (const key of Object.keys(WEATHER_FX)) {
      weather.set(key, 3);
      expect(weather.weather).toBe(key);
      expect(weather.chip.visible).toBe(true);
    }
  });

  test('a new layout resizes the tint and re-anchors the chip; destroy removes it all', () => {
    const { weather } = make();
    weather.set('RAIN', 5);
    const wide = battleLayout('single', { player: 1, enemy: 1 }, { width: 512, height: 216 });
    weather.setLayout(wide);
    expect(weather.tint.width).toBe(wide.full.width);
    expect(weather.chip.x + weather.chip.pillWidth).toBe(wide.weather.x);
    weather.setTheme(getTheme('light'));
    const parts = [weather.tint, weather.emitter, weather.chip];
    weather.destroy();
    expect(parts.every(p => p.destroyed)).toBe(true);
  });
});
