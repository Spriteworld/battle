/**
 * The species with female sprites in worlds/_base/pokemon (PokeAPI's `female/` folders, by national dex id; a few
 * are PokeAPI form ids). One set per folder: front/female, back/female, front/shiny/female, back/shiny/female,
 * icons/female, icons/shiny/female. A Pokémon not listed for a folder uses the plain sprite there, so no load asks
 * for a file that isn't on disk. Every female front has a female back: a copy of the plain back where the game
 * drew none (Golbat, Wobbuffet …: the difference doesn't show from behind). Oinkologne's (916) is made from frame 0
 * of Showdown's animated back, scaled to the front's size, outlined and set on its bottom line; Gen 9 has no other
 * back sprites. femaleSprites.test.js checks the sets against the folders; after adding files,
 * update the sets to match.
 */
export const FEMALE_SPRITES = Object.freeze({
  front: new Set([
    3, 12, 19, 20, 25, 26, 41, 42, 44, 45, 64, 65, 84, 85, 97, 111, 112, 118, 119, 123, 129, 130, 133, 154,
    165, 166, 178, 185, 186, 190, 194, 195, 198, 202, 203, 207, 208, 212, 214, 215, 217, 221, 224, 229, 232,
    255, 256, 257, 267, 269, 272, 274, 275, 307, 308, 315, 316, 317, 322, 323, 332, 350, 369, 396, 397, 398,
    399, 400, 401, 402, 403, 404, 405, 407, 415, 417, 418, 419, 424, 443, 444, 445, 449, 450, 453, 454, 456,
    457, 459, 460, 461, 464, 465, 473, 521, 592, 593, 668, 678, 876, 916, 10033, 10235
  ]),
  back: new Set([
    3, 12, 19, 20, 25, 26, 41, 42, 44, 45, 64, 65, 84, 85, 97, 111, 112, 118, 119, 123, 129, 130, 133, 154,
    165, 166, 178, 185, 186, 190, 194, 195, 198, 202, 203, 207, 208, 212, 214, 215, 217, 221, 224, 229, 232,
    255, 256, 257, 267, 269, 272, 274, 275, 307, 308, 315, 316, 317, 322, 323, 332, 350, 369, 396, 397, 398,
    399, 400, 401, 402, 403, 404, 405, 407, 415, 417, 418, 419, 424, 443, 444, 445, 449, 450, 453, 454, 456,
    457, 459, 460, 461, 464, 465, 473, 521, 592, 593, 668, 678, 876, 916, 10033, 10235
  ]),
  frontShiny: new Set([
    3, 12, 19, 20, 25, 26, 41, 42, 44, 45, 64, 65, 84, 85, 97, 111, 112, 118, 119, 123, 129, 130, 133, 154,
    165, 166, 178, 185, 186, 190, 194, 195, 198, 202, 203, 207, 208, 212, 214, 215, 217, 221, 224, 229, 232,
    255, 256, 257, 267, 269, 272, 274, 275, 307, 308, 315, 316, 317, 322, 323, 332, 350, 369, 396, 397, 398,
    399, 400, 401, 402, 403, 404, 405, 407, 415, 417, 418, 419, 424, 443, 444, 445, 449, 450, 453, 454, 456,
    457, 459, 460, 461, 464, 465, 473, 521, 592, 593, 668, 678, 876, 10235
  ]),
  backShiny: new Set([
    3, 12, 19, 20, 25, 26, 41, 42, 44, 45, 64, 65, 84, 85, 97, 111, 112, 118, 119, 123, 129, 130, 133, 154,
    165, 166, 178, 185, 186, 190, 194, 195, 198, 202, 203, 207, 208, 212, 214, 215, 217, 221, 224, 229, 232,
    255, 256, 257, 267, 269, 272, 274, 275, 307, 308, 315, 316, 317, 322, 323, 332, 350, 369, 396, 397, 398,
    399, 400, 401, 402, 403, 404, 405, 407, 415, 417, 418, 419, 424, 443, 444, 445, 449, 450, 453, 454, 456,
    457, 459, 460, 461, 464, 465, 473, 521, 592, 593, 668, 678, 876, 902, 10235
  ]),
  icon: new Set([
    25, 202, 449, 450, 521, 592, 593, 668, 678, 876, 902
  ]),
  iconShiny: new Set([
    25, 202, 449, 450, 521, 592, 593, 668, 678, 876, 902
  ]),
});

/** Whether a gender ('FEMALE', 'F', any case) is female. */
export function isFemale(gender) {
  return /^f/i.test(String(gender ?? ''));
}

/**
 * Whether a female of `species` has her own sprite in a folder.
 *
 * @param {number} species national dex id
 * @param {{kind?: 'front'|'back'|'icon', shiny?: boolean}} [opts]
 */
export function hasFemaleSprite(species, { kind = 'front', shiny = false } = {}) {
  return !!FEMALE_SPRITES[shiny ? `${kind}Shiny` : kind]?.has(Number(species));
}
