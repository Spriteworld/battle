/**
 * FireRed's pictures under a dark window theme: the party, the summary and character's screens draw the same light pictures tinted
 * (a tint multiplies, so white paper takes its colour and the outlines and shading stay), with light text over them.
 */

/** Phaser.CANVAS: its pictures can't be tinted, so they stay light, and so must their text. */
const CANVAS_RENDERER = 1;

/** The tints: `back` what is behind, `paper` the pages and cards on it. */
export const DARK_TINT = Object.freeze({ back: 0x2f3448, paper: 0x4a5272 });

/** A colour as it comes out under a tint: each channel multiplied. */
export function tinted(color, tint) {
  const channel = shift => Math.round(((color >> shift) & 0xff) * ((tint >> shift) & 0xff) / 255) << shift;
  return channel(16) | channel(8) | channel(0);
}

/** Whether a window theme is a dark one: its window's text is light. */
export function isDarkTheme(theme) {
  const n = Number.parseInt((theme?.text?.window?.color ?? '#484848').slice(1), 16);
  return (n >> 16) + ((n >> 8) & 0xff) + (n & 0xff) > 384;
}

/** Whether a screen's pictures are drawn dark: under a dark theme, where they can be tinted. */
export function darkPictures(scene, theme) {
  return isDarkTheme(theme) && scene?.sys?.renderer?.type !== CANVAS_RENDERER;
}
