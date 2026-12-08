/**
 * Pointer (mouse / touch) helpers shared by the menus. A click picks what it is on, as confirm would; a right
 * click is cancel. Widgets ask `InputController#isActive` first, so a click only reaches the screen that has the
 * input.
 */

/**
 * Whether a press is a cancel: the right (secondary) button.
 *
 * @param {Phaser.Input.Pointer|{button?: number, rightButtonDown?: () => boolean}|null} pointer
 * @returns {boolean}
 */
export function isCancelPress(pointer) {
  if (!pointer) return false;
  if (typeof pointer.rightButtonDown === 'function' && pointer.rightButtonDown()) return true;
  return pointer.button === 2;
}

/**
 * Whether a point lies inside a rect (logical px; right and bottom edges excluded).
 *
 * @param {{x: number, y: number, width: number, height: number}|null} rect
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function inRect(rect, x, y) {
  return !!rect && x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}
