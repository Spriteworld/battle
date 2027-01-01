/**
 * How a Pokémon went down, for the result's `faints`: what did it (the `damage` event's cause) and which foe.
 * The foe is the one whose damage it was; for damage with no foe behind it (poison, recoil, an ally's Earthquake) the
 * first one it was facing.
 *
 * @param {import('../Battle.js').default} battle
 * @param {import('./Battler.js').default} b - the one that fainted
 * @param {string} cause
 * @param {import('./Battler.js').default|null} [source]
 * @returns {{cause: string, foe: {species: number, level: number, wild: boolean, ghost?: true}|null}} `wild` is false
 *   for a trainer's; `ghost`: nobody had identified it (config.ghost)
 */
export function faintRecord(battle, b, cause, source = null) {
  const foes = battle.field.opponentsOf(b);
  const foe = source && source.side !== b.side ? source : foes.find(o => !o.isFainted()) ?? foes[0];
  if (!foe) return { cause, foe: null };
  return {
    cause,
    foe: { species: foe.baseSpecies.id, level: foe.level, wild: !!foe.wild, ...(foe.disguised ? { ghost: true } : {}) },
  };
}

/**
 * `BattleResult.faints`: the party Pokémon that fainted in the battle and are still down at its end.
 * @param {import('./Battler.js').default[]} party
 * @returns {Array<{partyIndex: number, cause: string, foe: object|null}>} party indexes within `party`
 */
export function partyFaints(party) {
  return party.flatMap((b, partyIndex) => (b.isFainted() && b.battleData.faint ? [{ partyIndex, ...b.battleData.faint }] : []));
}
