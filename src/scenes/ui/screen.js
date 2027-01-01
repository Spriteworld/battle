/**
 * The battle UI's logical screen: 384×216 (PokeRogue's 320×180 zoomed out by 1.2, so the field shows more around
 * the Pokémon), zoomed to fit whatever canvas the game runs at (character's 1920×1024 RESIZE canvas, the dev
 * page's 1920×1080). Everything in BattleScene is laid out in these units; the main camera does the scaling.
 * No Phaser import, so it is unit-tested directly.
 *
 * FOV, like character's overworld option (0 … 10): at 0 the screen is 384×216; higher steps make it bigger (still
 * 16:9) on canvases big enough to draw it at `MIN_FOV_ZOOM` or more, so the field spreads out while the sprites,
 * boxes and text keep their pixel size. On a small canvas every step is the 384×216 screen.
 */

export const SCREEN_WIDTH = 384;
export const SCREEN_HEIGHT = 216;

/**
 * Text is drawn at this many times its logical size and scaled back down (as PokeRogue does), so the pixel
 * font stays crisp under the camera zoom.
 */
export const TEXT_RESOLUTION = 6;

/** FOV steps (character's option): 0 = the 384×216 screen, 10 = the widest the canvas allows. */
export const FOV_MIN = 0;
export const FOV_MAX = 10;
export const FOV_DEFAULT = FOV_MIN;

/** The widest FOV still draws a logical pixel this many canvas pixels wide (pixel art stays readable). */
export const MIN_FOV_ZOOM = 3;
/** And is at most this many times the 384×216 screen. */
export const MAX_FOV_GROWTH = 1.6;

/**
 * Clamp an FOV value; anything not a number is `FOV_DEFAULT`.
 *
 * @param {*} fov
 * @returns {number}
 */
export function clampFov(fov) {
  const n = fov == null || fov === '' ? NaN : Number(fov);
  return Number.isFinite(n) ? Math.min(FOV_MAX, Math.max(FOV_MIN, n)) : FOV_DEFAULT;
}

/**
 * The logical screen for an FOV step on a canvas: 384×216 grown by up to `MAX_FOV_GROWTH`, as far as the canvas
 * still draws it at `MIN_FOV_ZOOM` or more. Steps are spaced evenly in log size (each one widens the view by the
 * same ratio), as character's overworld FOV is. Sizes are whole and even, so the screen centre is a whole pixel.
 *
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {number} [fov=FOV_DEFAULT] FOV_MIN … FOV_MAX
 * @returns {{width: number, height: number}}
 */
export function screenSize(canvasWidth, canvasHeight, fov = FOV_DEFAULT) {
  const fit = Math.min(canvasWidth / SCREEN_WIDTH, canvasHeight / SCREEN_HEIGHT);
  const most = Math.min(MAX_FOV_GROWTH, Math.max(1, (fit > 0 ? fit : 0) / MIN_FOV_ZOOM));
  const t = (clampFov(fov) - FOV_MIN) / (FOV_MAX - FOV_MIN);
  const k = Math.pow(most, t);
  const even = n => 2 * Math.round(n / 2);
  return { width: even(SCREEN_WIDTH * k), height: even(SCREEN_HEIGHT * k) };
}

/**
 * Zoom that fits the logical screen inside a canvas, and the part of the world the camera then shows
 * (wider or taller than the logical screen when the aspect ratios differ; the arena background fills it).
 *
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {{integer?: boolean, screen?: {width: number, height: number}}} [opts] integer: round the zoom down to a
 *   whole number (sharper pixels, smaller UI); screen: the logical screen (`screenSize`), 384×216 by default
 * @returns {{zoom: number, view: {x: number, y: number, width: number, height: number}}}
 */
export function fitScreen(canvasWidth, canvasHeight, { integer = false, screen } = {}) {
  const sw = screen?.width ?? SCREEN_WIDTH;
  const sh = screen?.height ?? SCREEN_HEIGHT;
  let zoom = Math.min(canvasWidth / sw, canvasHeight / sh);
  if (integer && zoom >= 1) zoom = Math.floor(zoom);
  if (!(zoom > 0)) zoom = 1;
  const width = canvasWidth / zoom;
  const height = canvasHeight / zoom;
  return {
    zoom,
    view: { x: (sw - width) / 2, y: (sh - height) / 2, width, height },
  };
}

/**
 * Point a camera at the logical screen: zoom to fit and centre it.
 *
 * @param {{setZoom: Function, centerOn: Function}} camera a Phaser camera
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {{integer?: boolean, screen?: {width: number, height: number}}} [opts]
 * @returns {ReturnType<typeof fitScreen>}
 */
export function applyScreen(camera, canvasWidth, canvasHeight, opts) {
  const fit = fitScreen(canvasWidth, canvasHeight, opts);
  camera.setZoom(fit.zoom);
  camera.centerOn((opts?.screen?.width ?? SCREEN_WIDTH) / 2, (opts?.screen?.height ?? SCREEN_HEIGHT) / 2);
  return fit;
}

/**
 * Keep a camera to the logical screen: its viewport is the screen's part of the canvas, so whatever slides, flies or
 * is drawn past the edges is cut off there rather than showing in the bars a canvas of another shape has. The screen
 * itself lands where `applyScreen` alone puts it.
 *
 * @param {{setViewport: Function, setZoom: Function, centerOn: Function}} camera a Phaser camera
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {{integer?: boolean, screen?: {width: number, height: number}}} [opts]
 * @returns {ReturnType<typeof fitScreen>}
 */
export function clipToScreen(camera, canvasWidth, canvasHeight, opts) {
  const { zoom } = fitScreen(canvasWidth, canvasHeight, opts);
  // The same whole number of pixels off both sides keeps the middle in the middle.
  const bar = (canvas, size) => Math.max(0, Math.floor((canvas - size * zoom) / 2 + 1e-6));
  const x = bar(canvasWidth, opts?.screen?.width ?? SCREEN_WIDTH);
  const y = bar(canvasHeight, opts?.screen?.height ?? SCREEN_HEIGHT);
  camera.setViewport(x, y, canvasWidth - 2 * x, canvasHeight - 2 * y);
  return applyScreen(camera, canvasWidth, canvasHeight, opts);
}
