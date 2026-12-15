/**
 * Tera types' colours and names, shared by the Tera shader (`teraPipeline.js`) and the info box's Tera pill
 * (`indicators.js`). No Phaser here.
 */

/** PokeRogue's getTypeRgb (src/data/type.ts, AGPL-3.0): each type's colour, and Stellar's white. */
export const TERA_RGB = {
  NORMAL: [168, 168, 120], FIGHTING: [192, 48, 40], FLYING: [168, 144, 240], POISON: [160, 64, 160],
  GROUND: [224, 192, 104], ROCK: [184, 160, 56], BUG: [168, 184, 32], GHOST: [112, 88, 152], STEEL: [184, 184, 208],
  FIRE: [240, 128, 48], WATER: [104, 144, 240], GRASS: [120, 200, 80], ELECTRIC: [248, 208, 48], PSYCHIC: [248, 88, 136],
  ICE: [152, 216, 216], DRAGON: [112, 56, 248], DARK: [112, 88, 72], FAIRY: [232, 136, 200], STELLAR: [255, 255, 255],
};

/** A type's RGB (0–255 each); an unknown type is white, like Stellar. */
function rgb(type) {
  return TERA_RGB[String(type ?? '').toUpperCase()] ?? TERA_RGB.STELLAR;
}

/** A Tera type's colour, 0–1 per channel (for the shader). */
export function teraColor(type) {
  return rgb(type).map(c => c / 255);
}

/** A Tera type's colour as 0xRRGGBB (for a fill). */
export function teraHex(type) {
  const [r, g, b] = rgb(type);
  return (r << 16) | (g << 8) | b;
}

/** A Tera type's name (`FIRE` → `Fire`). */
export function teraTypeName(type) {
  const s = String(type ?? '').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
