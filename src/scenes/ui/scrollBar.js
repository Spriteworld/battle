import Phaser from 'phaser';
import { isCancelPress } from '../input/pointer.js';

/** How wide a scroll bar is drawn, and how wide it is to a mouse or a finger (logical px). */
export const SCROLL_BAR_W = 5;
const GRAB_W = 14;
const MIN_THUMB = 12;

/**
 * Where a bar's thumb is on a track `height` px long, with `visible` of `count` rows shown from row `top`.
 * @returns {{y: number, height: number}}
 */
export function scrollThumb({ height, count, visible, top }) {
  const thumb = Math.min(height, Math.max(MIN_THUMB, Math.round((height * visible) / count)));
  const last = Math.max(1, count - visible);
  return { y: Math.round(((height - thumb) * Math.max(0, Math.min(last, top))) / last), height: thumb };
}

/** The first row shown with the thumb's top edge at `y`. */
export function scrollRow({ height, count, visible }, y) {
  const room = height - scrollThumb({ height, count, visible, top: 0 }).height;
  const last = Math.max(0, count - visible);
  return room > 0 ? Math.max(0, Math.min(last, Math.round((y / room) * last))) : 0;
}

/**
 * The cursor for a list scrolled to `top`: the nearest row shown, not one that `skip` says can't have it (a heading).
 * Nor the first one shown when its heading is just above, as lists scroll up to show that.
 */
export function cursorInView(cursor, { top, visible, count, skip = () => false }) {
  const rows = Array.from({ length: Math.min(visible, count - top) }, (_, i) => top + i).filter(i => !skip(i));
  const open = rows.filter(i => i !== top || i === 0 || !skip(i - 1));
  const from = open.length ? open : rows;
  return from.reduce((best, i) => (Math.abs(i - cursor) < Math.abs(best - cursor) ? i : best), from[0] ?? cursor);
}

/** The drag going on in each scene. */
const drags = new WeakMap();

/** Whether a scroll bar of the scene is held now: the pointer is then not on anything else. */
export const isScrolling = scene => !!drags.get(scene)?.pointer.isDown;

/** Follow the pointer until it lets go. Each scroll may draw the bar anew: the new one takes the drag over. */
function startDrag(scene, bar, pointer, localY) {
  drags.get(scene)?.end();
  const { input } = scene;
  const { thumb } = bar;
  const m = bar.zone.getWorldTransformMatrix();
  const scale = Math.hypot(m.c, m.d) * (scene.cameras?.main?.zoom ?? 1) || 1;
  // On the thumb it is held where it was pressed; elsewhere on the track its middle comes there.
  const held = localY >= thumb.y && localY <= thumb.y + thumb.height ? localY - thumb.y : thumb.height / 2;
  const from = pointer.y;
  const drag = { bar, pointer };
  const move = (p) => {
    if (p !== pointer) return;
    if (!p.isDown || !drag.bar.zone.scene || !drag.bar.listening()) { drag.end(); return; }
    const { track, top, onScroll } = drag.bar;
    const next = scrollRow(track, localY + (p.y - from) / scale - held);
    if (next !== top) onScroll(next);
  };
  const up = (p) => { if (p === pointer) drag.end(); };
  drag.end = () => {
    input.off('pointermove', move);
    input.off('pointerup', up);
    input.off('pointerupoutside', up);
    if (drags.get(scene) === drag) drags.delete(scene);
  };
  drags.set(scene, drag);
  input.on('pointermove', move);
  input.on('pointerup', up);
  input.on('pointerupoutside', up);
  move(pointer);
}

// ─── Wheel ──────────────────────────────────────────────────────────────────

/** Rows a notch of the mouse wheel scrolls (fewer in a short list), and the px a browser reports for one. */
const NOTCH_ROWS = 3;
const NOTCH_PX = 100;
/** px in one unit of each WheelEvent.deltaMode: pixels, lines (Firefox: 3 a notch), pages. */
const DELTA_PX = [1, NOTCH_PX / 3, NOTCH_PX * 4];

/** Each scene's bars on screen, its one wheel handler, and the part of a row the wheel has turned so far. */
const wheels = new WeakMap();

/** Whether an object and everything it is in shows. */
const isShown = (object) => {
  for (let o = object; o; o = o.parentContainer) if (o.visible === false) return false;
  return true;
};

/** The bar the wheel turns now: the newest one on screen whose list has the input. */
const wheelBar = scene => [...(wheels.get(scene)?.bars ?? [])].reverse().find(bar => bar.listening() && isShown(bar.zone));

/** Whether the wheel scrolls a list of the scene now, for a screen that otherwise moves its cursor with it. */
export const wheelScrolls = scene => !!wheelBar(scene);

/** Scroll by a turn of the wheel. A trackpad's many small ones add up to rows. */
function turnWheel(scene, dy, mode = 0) {
  const state = wheels.get(scene);
  const bar = wheelBar(scene);
  if (!bar || !dy || drags.has(scene)) return;
  const { count, visible } = bar.track;
  const perNotch = Math.max(1, Math.min(NOTCH_ROWS, Math.floor(visible / 2)));
  if (Math.sign(dy) !== Math.sign(state.turned)) state.turned = 0;
  state.turned += (dy * (DELTA_PX[mode] ?? 1) * perNotch) / NOTCH_PX;
  const rows = Math.trunc(state.turned + Math.sign(dy) * 1e-6); // three lines are a whole notch
  if (!rows) return;
  state.turned -= rows;
  const next = Math.max(0, Math.min(count - visible, bar.top + rows));
  if (next !== bar.top) bar.onScroll(next);
}

/** Let the wheel turn a bar while its zone lives. */
function takeWheel(scene, bar) {
  if (!wheels.has(scene)) {
    wheels.set(scene, { bars: new Set(), turned: 0, handler: (pointer, over, dx, dy) => turnWheel(scene, dy, pointer?.event?.deltaMode) });
  }
  const { bars, handler } = wheels.get(scene);
  if (!bars.size) scene.input?.on?.('wheel', handler);
  bars.add(bar);
  bar.zone.once('destroy', () => {
    bars.delete(bar);
    if (!bars.size) scene.input?.off?.('wheel', handler);
  });
}

// ─── Bar ────────────────────────────────────────────────────────────────────

/**
 * A scroll bar to drag, or to press anywhere along; the mouse wheel scrolls its list, wherever the mouse is. Nothing when every row shows. Not added anywhere: the caller puts
 * the parts in its container, over the rows.
 * @param {Phaser.Scene} scene
 * @param {object} opts
 * @param {number} opts.x - its left edge
 * @param {number} opts.y
 * @param {number} opts.height
 * @param {number} opts.count - rows
 * @param {number} opts.visible - rows shown
 * @param {number} opts.top - the first one shown
 * @param {{track: number, thumb: number}} opts.colors
 * @param {(top: number) => void} [opts.onScroll] - show the rows from `top` on; without it the bar only shows the place
 * @param {() => boolean} [opts.listening] - whether the screen has the input now
 * @param {boolean} [opts.wheel] - whether the wheel scrolls it: not with something over the list
 * @returns {Phaser.GameObjects.GameObject[]}
 */
export function scrollBar(scene, { x, y, height, count, visible, top, colors, onScroll, listening = () => true, wheel = true }) {
  if (count <= visible) return [];
  const track = { height, count, visible };
  const thumb = scrollThumb({ ...track, top });
  const g = new Phaser.GameObjects.Graphics(scene);
  g.fillStyle(colors.track, 1).fillRect(x, y, SCROLL_BAR_W, height);
  g.fillStyle(colors.thumb, 1).fillRect(x, y + thumb.y, SCROLL_BAR_W, thumb.height);
  if (!onScroll) return [g];
  const zone = new Phaser.GameObjects.Zone(scene, x + SCROLL_BAR_W / 2 - GRAB_W / 2, y, GRAB_W, height).setOrigin(0, 0);
  zone.setInteractive({ useHandCursor: true });
  const bar = { zone, x, y, track, thumb, top, onScroll, listening };
  const drag = drags.get(scene);
  if (drag && drag.bar.x === x && drag.bar.y === y) drag.bar = bar;
  zone.on('pointerdown', (pointer, localX, localY) => {
    if (!isCancelPress(pointer) && listening()) startDrag(scene, bar, pointer, localY);
  });
  if (wheel) takeWheel(scene, bar);
  return [g, zone];
}
