import Window from '../ui/Window.js';
import { cardTheme } from './partyArt.js';

/** The area a screen's ground covers: the whole screen where it dims what is under it, else its rect and `bleed` round it. */
export function groundArea({ shade, screen, rect, bleed = 0 }) {
  if (shade) return { x: 0, y: 0, width: screen.width, height: screen.height };
  return { x: rect.x - bleed, y: rect.y - bleed, width: rect.width + bleed * 2, height: rect.height + bleed * 2 };
}

/** The teal panel behind the cards over `area`, or null while the pictures aren't in. */
export function groundWindow(scene, theme, area) {
  const look = cardTheme(scene, theme);
  if (!look.windows.ground) return null;
  // An even height keeps its stripes in step with the picture's bottom edge.
  const height = Math.ceil(area.height / 2) * 2;
  return new Window(scene, area.x, area.y, area.width, height, { theme: look, role: 'ground', add: false });
}
