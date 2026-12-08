import { Abilities, getSpeciesPassive } from '@spriteworld/pokemon-data';
import { BOSS_FORMATS } from './bossSegments.js';

/**
 * PokeRogue passives (an extra; docs/BattleTypes.md "Passives"): a second ability that works alongside a
 * Pokémon's own. The table is PokeRogue's species passives (data `getSpeciesPassive`).
 *
 * - On for every battler with `options.extras.passives`.
 * - Bosses always have theirs: the enemy side in the `boss` and `raid` formats, and any Pokémon with boss
 *   segments (`battler.boss`, so call this after initBossSegments).
 * - `spec.passive` overrides the table: an ability key, or `false` for none.
 * - A passive needs the `abilities` battle feature and an ability introduced by the battle's `abilityGen`
 *   (data `getAvailableAbility(key, rules)`); one equal to the Pokémon's own ability is dropped.
 */

/**
 * The passive a battler gets in this battle, or null.
 * @param {import('../Battle.js').default} battle
 * @param {import('./Battler.js').default} b
 * @param {number} sideIndex - 0 the player's side, 1 the enemy's
 * @returns {string|null}
 */
export function passiveFor(battle, b, sideIndex) {
  const on = battle.config.options.extras.passives === true
    || !!b.boss || (sideIndex === 1 && BOSS_FORMATS.has(battle.format));
  if (!on || b.spec.passive === false) return null;
  const def = Abilities.getAvailableAbility(b.spec.passive ?? getSpeciesPassive(b.species.id), battle.rules);
  return def && def.id !== b.ability ? def.id : null;
}

/** Give every party Pokémon on both sides its passive (or null). */
export function initPassives(battle) {
  for (const side of battle.field.sides) {
    for (const b of side.party) b.passive = passiveFor(battle, b, side.index);
  }
}
