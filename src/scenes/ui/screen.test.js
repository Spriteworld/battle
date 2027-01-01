import {
  fitScreen, applyScreen, clipToScreen, screenSize, clampFov, SCREEN_WIDTH, SCREEN_HEIGHT, FOV_MAX, MIN_FOV_ZOOM, MAX_FOV_GROWTH,
} from './screen.js';

describe('fitScreen', () => {
  test('fits the 384×216 screen inside the canvas', () => {
    expect(SCREEN_WIDTH).toBe(384);
    expect(SCREEN_HEIGHT).toBe(216);
    expect(fitScreen(1920, 1080).zoom).toBe(5);
    expect(fitScreen(960, 640).zoom).toBe(2.5);
    expect(fitScreen(1920, 1024).zoom).toBeCloseTo(1024 / 216);
  });

  test('the view covers the canvas, centred on the logical screen', () => {
    const { view, zoom } = fitScreen(960, 640);
    expect(view.width * zoom).toBeCloseTo(960);
    expect(view.height * zoom).toBeCloseTo(640);
    expect(view.x + view.width / 2).toBeCloseTo(SCREEN_WIDTH / 2);
    expect(view.y + view.height / 2).toBeCloseTo(SCREEN_HEIGHT / 2);
    expect(view.height).toBeGreaterThan(SCREEN_HEIGHT);
  });

  test('integer zoom rounds down', () => {
    expect(fitScreen(1920, 1024, { integer: true }).zoom).toBe(4);
  });

  test('applyScreen zooms and centres the camera', () => {
    const camera = { setZoom: jest.fn(), centerOn: jest.fn() };
    applyScreen(camera, 960, 540);
    expect(camera.setZoom).toHaveBeenCalledWith(2.5);
    expect(camera.centerOn).toHaveBeenCalledWith(192, 108);
  });
});

describe('screenSize', () => {
  test('FOV 0 is the 384×216 screen on any canvas', () => {
    expect(screenSize(1920, 1080, 0)).toEqual({ width: 384, height: 216 });
    expect(screenSize(3840, 2160)).toEqual({ width: 384, height: 216 });
  });

  test('the widest FOV grows the screen as far as the canvas still draws it at MIN_FOV_ZOOM, up to MAX_FOV_GROWTH', () => {
    const wide = screenSize(1920, 1080, FOV_MAX);
    expect(wide.width / SCREEN_WIDTH).toBeCloseTo(MAX_FOV_GROWTH, 2);
    expect(fitScreen(1920, 1080, { screen: wide }).zoom).toBeGreaterThanOrEqual(MIN_FOV_ZOOM);
    // 1366×768: the canvas allows less growth.
    const laptop = screenSize(1366, 768, FOV_MAX);
    expect(laptop.width).toBeLessThan(wide.width);
    expect(fitScreen(1366, 768, { screen: laptop }).zoom).toBeGreaterThanOrEqual(MIN_FOV_ZOOM - 0.02);
  });

  test('a small canvas keeps the 384×216 screen at every FOV', () => {
    expect(screenSize(960, 540, FOV_MAX)).toEqual({ width: 384, height: 216 });
  });

  test('steps grow the screen evenly, stay 16:9 and even', () => {
    const widths = [0, 2, 4, 6, 8, 10].map(f => screenSize(1920, 1080, f).width);
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1]);
    for (let f = 0; f <= 10; f++) {
      const s = screenSize(1920, 1080, f);
      expect(s.width % 2).toBe(0);
      expect(s.height % 2).toBe(0);
      expect(s.width / s.height).toBeCloseTo(16 / 9, 1);
    }
  });

  test('clampFov clamps, and reads anything else as the default', () => {
    expect(clampFov(12)).toBe(10);
    expect(clampFov(-1)).toBe(0);
    expect(clampFov('7')).toBe(7);
    expect(clampFov(undefined)).toBe(0);
    expect(clampFov('wide')).toBe(0);
  });

  test('fitScreen and applyScreen centre a bigger screen', () => {
    const screen = { width: 614, height: 346 };
    const camera = { setZoom: jest.fn(), centerOn: jest.fn() };
    applyScreen(camera, 1920, 1080, { screen });
    expect(camera.setZoom).toHaveBeenCalledWith(Math.min(1920 / 614, 1080 / 346));
    expect(camera.centerOn).toHaveBeenCalledWith(307, 173);
  });
});

describe('clipToScreen', () => {
  const clip = (...args) => {
    const camera = { setViewport: jest.fn(), setZoom: jest.fn(), centerOn: jest.fn() };
    clipToScreen(camera, ...args);
    return [...camera.setViewport.mock.calls[0], camera.setZoom.mock.calls[0][0]];
  };

  test('a canvas of the screen\'s shape is used whole', () => {
    expect(clip(960, 540)).toEqual([0, 0, 960, 540, 2.5]);
  });

  test('a wider or taller one keeps bars, the same on both sides', () => {
    expect(clip(1200, 540)).toEqual([120, 0, 960, 540, 2.5]);
    expect(clip(384, 700)).toEqual([0, 242, 384, 216, 1]);
    const [x, , width] = clip(1001, 217);
    expect(2 * x + width).toBe(1001);
    expect(width).toBeGreaterThanOrEqual(384 * 217 / 216);
  });
});
