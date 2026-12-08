import { normalizeItemId, getBall } from '@spriteworld/pokemon-data';

/**
 * The player's bag during a battle. As in the decomps there is one bag: the battle reads the
 * game's own bag and takes an item out of it the moment the item is used (pokeemerald
 * RemoveBagItem in item_use.c). There is no copy and nothing to write back afterwards.
 *
 * `player.bag` is either
 * - a plain `{ itemId: count }` object, changed in place, or
 * - an adapter over the game's bag: `{ list(): Iterable<[itemId, count]>, remove(itemId): void }`
 *   (character wraps its Vuex bag store this way).
 */

/**
 * The engine's id for a bag item: data's normalizeItemId, except that Poké Balls in any spelling
 * ('Poké Ball', 'POKEBALL', 'poke_ball') become the ball id ('poke_ball').
 */
export function bagItemId(item) {
  const ball = getBall(item, 2) ?? getBall(item, 3);
  return ball ? ball.id : normalizeItemId(item);
}

/** True when `bag` is a usable `player.bag` value. */
export function isBag(bag) {
  if (bag && typeof bag.list === 'function' && typeof bag.remove === 'function') return true;
  return !!bag && typeof bag === 'object' && Object.values(bag).every(n => Number.isInteger(n) && n >= 0);
}

/** Wrap `player.bag` so the engine can read counts and take items. */
export function bagPort(bag) {
  if (typeof bag.list === 'function') return bag;
  return {
    list: () => Object.entries(bag),
    remove(id) {
      const key = Object.keys(bag).find(k => bagItemId(k) === id && bag[k] > 0);
      if (key !== undefined) bag[key]--;
    },
  };
}

/** Current counts by normalised id. */
export function bagCounts(port) {
  const out = {};
  for (const [item, count] of port.list()) {
    if (!(count > 0)) continue;
    const id = bagItemId(item);
    out[id] = (out[id] ?? 0) + count;
  }
  return out;
}
