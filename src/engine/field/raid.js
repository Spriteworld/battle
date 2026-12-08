/**
 * Raid rules (format 'raid'; the world's ruleset `raid` block, data Mechanics.resolveRuleset):
 *
 * - `turnLimit`: the raid is lost at the end of that turn if the boss still stands (`raid:turn-limit`).
 * - `faintLimit`: the raid is lost once that many of the player side's Pokémon have fainted (`raid:faint-limit`).
 * - `reviveAfter`: a fainted Pokémon comes back with full HP and no status at the end of the turn that many
 *   turns after it fainted (0: the same turn), into its slot if that is empty (`raid:revive`). While it waits it
 *   still counts as usable, so the raid isn't lost when all four are down at once.
 *
 * `canRun` is Battle.canRun / AttemptRunPhase and `catchOnWin` RaidCatchPhase.
 */

/** The raid rules, or null when the battle isn't a raid. */
export function raidRules(battle) {
  return battle.format === 'raid' ? battle.ruleset.raid : null;
}

/**
 * A player-side Pokémon fainted (FaintPhase): count it for `faintLimit` and set its revive for `reviveAfter`.
 * @returns {boolean} true when the raid is lost
 */
export function raidFaint(battle, b, slot) {
  const rules = raidRules(battle);
  if (!rules || !b.side.isPlayer) return false;
  battle.raidFaints = (battle.raidFaints ?? 0) + 1;
  if (rules.faintLimit !== null && battle.raidFaints >= rules.faintLimit) {
    battle.emit('raid:faint-limit', { faints: battle.raidFaints, limit: rules.faintLimit });
    battle.message('raidFaintLimit');
    battle.end('lose');
    return true;
  }
  if (rules.reviveAfter !== null) {
    b.reviveTurn = battle.turn + rules.reviveAfter;
    b.reviveSlot = slot;
  }
  return false;
}

/**
 * End of a turn (ReplaceFaintedPhase, before refilling): the turn limit, then revivals.
 * @returns {boolean} true when the raid is lost
 */
export function raidTurnEnd(battle) {
  const rules = raidRules(battle);
  if (!rules) return false;
  if (rules.turnLimit !== null && battle.turn >= rules.turnLimit) {
    const boss = battle.field.enemy.party.find(b => !b.isFainted());
    battle.emit('raid:turn-limit', { turn: battle.turn, limit: rules.turnLimit });
    battle.message('raidTurnLimit', { pokemon: boss ? battle.nameOf(boss) : 'The POKéMON' });
    battle.end('lose');
    return true;
  }
  const side = battle.field.player;
  for (const b of side.party) {
    if (b.reviveTurn == null || b.reviveTurn > battle.turn) continue;
    b.reviveTurn = null;
    b.hp = b.maxHp;
    b.status = null;
    b.statusTurns = 0;
    const slot = b.reviveSlot;
    b.reviveSlot = -1;
    battle.emit('raid:revive', { side: side.index, partyIndex: b.partyIndex, hp: b.hp, maxHp: b.maxHp, ...side.ownerTag(b) });
    battle.message('raidRevived', { pokemon: b.name });
    if (slot >= 0 && side.slots[slot] < 0) battle.sendOut(side, slot, b.partyIndex);
  }
  return false;
}
