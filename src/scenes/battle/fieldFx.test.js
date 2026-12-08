import { WEATHER } from '@spriteworld/pokemon-data';
import { FX_TEXTURES, WEATHER_FX, weatherEmitter, battlerRect, sideRect, barrierPanels, spikePoints, BARRIERS,
  BATTLER_BARRIERS } from './fieldFx.js';
import { battleLayout, rectsOverlap } from './layout.js';
import { getTheme } from '../ui/themes.js';

describe('WEATHER_FX', () => {
  test('every data weather but NONE has a look, and every particle texture exists', () => {
    for (const w of Object.values(WEATHER).filter(k => k !== 'NONE')) {
      expect(WEATHER_FX[w]).toBeDefined();
      const p = WEATHER_FX[w].particles;
      if (p) expect(FX_TEXTURES[p.texture]).toBeDefined();
    }
    for (const key of Object.keys(WEATHER_FX)) expect(Object.values(WEATHER)).toContain(key);
  });

  test('textures draw inside their size', () => {
    for (const t of Object.values(FX_TEXTURES)) {
      for (const [m, x, y, w, h] of t.draw) {
        if (m !== 'fillRect') continue;
        expect(x + w).toBeLessThanOrEqual(t.width);
        expect(y + h).toBeLessThanOrEqual(t.height);
      }
    }
  });
});

describe('weatherEmitter', () => {
  const screen = { width: 384, height: 216 };

  test('rain falls from a line above the screen across its width', () => {
    const c = weatherEmitter('RAIN', screen);
    expect(c.y.max).toBeLessThan(0);
    expect(c.x.min).toBeLessThan(0);
    expect(c.x.max).toBeGreaterThan(screen.width);
    expect(c.speedY.min).toBeGreaterThan(0);
  });

  test('sand blows in from the left; a wider screen widens the stream', () => {
    expect(weatherEmitter('SANDSTORM', screen).x.max).toBeLessThan(0);
    expect(weatherEmitter('RAIN', { width: 600, height: 216 }).x.max).toBeGreaterThan(600);
  });

  test('sun glints add light', () => {
    expect(weatherEmitter('SUN', screen, { blendAdd: 7 }).blendMode).toBe(7);
  });

  test('no weather, no emitter', () => {
    expect(weatherEmitter(null, screen)).toBeNull();
    expect(weatherEmitter('NONE', screen)).toBeNull();
  });
});

describe('side geometry', () => {
  const FORMATS = [['single', 1, 1], ['double', 2, 2], ['triple', 3, 3], ['sextuple', 6, 6], ['raid', 4, 1]];

  test.each(FORMATS)('%s: each side\'s box wraps its own Pokémon and stays clear of the other side\'s boxes', (f, p, e) => {
    const layout = battleLayout(f, { player: p, enemy: e });
    for (const side of [0, 1]) {
      const r = sideRect(layout, side);
      for (const b of Object.values(layout.battlers).filter(x => x.side === side)) {
        const body = battlerRect(b);
        expect(r.x).toBeLessThanOrEqual(body.x);
        expect(r.x + r.width).toBeGreaterThanOrEqual(body.x + body.width);
      }
    }
  });

  test('two screens on a side step towards the field\'s middle', () => {
    const r = { x: 200, y: 40, width: 80, height: 60 };
    const enemy = barrierPanels(r, BARRIERS, 1);
    expect(enemy.map(p => p.key)).toEqual(['LIGHT_SCREEN', 'REFLECT']);
    expect(enemy[1].x).toBeLessThan(enemy[0].x);
    expect(barrierPanels(r, ['REFLECT'], 0)[0]).toEqual({ key: 'REFLECT', ...r });
  });

  test('screens and Gen 1 screens have a colour in every theme', () => {
    for (const t of ['dark', 'light']) {
      for (const k of [...BARRIERS, ...Object.values(BATTLER_BARRIERS), 'SAFEGUARD', 'SPIKES']) {
        expect(getTheme(t).indicators.screen[k]).toEqual(expect.any(Number));
      }
    }
  });

  test('three spikes a layer, inside the box\'s width, never below maxY', () => {
    const r = { x: 100, y: 100, width: 60, height: 50 };
    expect(spikePoints(r, 0)).toEqual([]);
    const pts = spikePoints(r, 3, 152);
    expect(pts).toHaveLength(9);
    for (const s of pts) {
      expect(s.x).toBeGreaterThan(r.x);
      expect(s.x).toBeLessThan(r.x + r.width);
      expect(s.y).toBeLessThanOrEqual(152);
    }
  });

  test('the side boxes of a single battle do not overlap', () => {
    const layout = battleLayout('single', { player: 1, enemy: 1 });
    expect(rectsOverlap(sideRect(layout, 0), sideRect(layout, 1))).toBe(false);
  });
});
