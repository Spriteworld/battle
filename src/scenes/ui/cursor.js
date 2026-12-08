/**
 * Menu cursor movement on a grid, filled row by row. Pure, so every menu moves the same way and tests cover
 * the edges. Movement stops at the edges (no wrap), like the mainline battle menus; Up / Down on a single
 * column wrap when `wrap` is set (long lists such as the bag).
 */

/**
 * @param {number} index current cell
 * @param {'up'|'down'|'left'|'right'} action
 * @param {{count: number, columns?: number, wrap?: boolean}} grid
 * @returns {number} the new index (unchanged when the move leaves the grid)
 */
export function moveCursor(index, action, { count, columns = 1, wrap = false }) {
  if (count <= 0) return 0;
  const col = index % columns;
  let next = index;
  if (action === 'left' && col > 0) next = index - 1;
  else if (action === 'right' && col < columns - 1 && index + 1 < count) next = index + 1;
  else if (action === 'up') next = index - columns >= 0 ? index - columns : wrap && columns === 1 ? count - 1 : index;
  else if (action === 'down') next = index + columns < count ? index + columns : wrap && columns === 1 ? 0 : index;
  return next;
}

/**
 * The first index of a scroll window that keeps `index` visible.
 *
 * @param {number} index
 * @param {number} top current first visible index
 * @param {number} visible rows shown
 * @returns {number}
 */
export function scrollTop(index, top, visible) {
  if (index < top) return index;
  if (index >= top + visible) return index - visible + 1;
  return top;
}
