import { STATS, slotOfIndex } from '@spriteworld/data';

/**
 * Read-only view of a Battler for data/ attrs (the ctx port's `BattlerView`).
 * Getters read live battler state, so a view stays valid for the whole battle.
 * Gen 1 has one Special stat: its stage lives in `spAttack` and is mirrored as `special`.
 *
 * @implements {import('@spriteworld/data').BattlerView}
 */
export default class BattlerView {
  /** @param {import('./Battler.js').default} battler */
  constructor(battler) {
    Object.defineProperty(this, 'battler', { value: battler, enumerable: false });
  }

  get index() { return this.battler.battlerIndex; }
  get side() { return this.battler.side?.isPlayer ? 'player' : 'enemy'; }
  /** Position on its side; -1 off the field. */
  get slot() { return this.battler.battlerIndex >= 0 ? slotOfIndex(this.battler.battlerIndex) : -1; }
  get species() { return this.battler.species.species; }
  /** Display name: the nickname or the species, upper case (Illusion copies it). */
  get name() { return this.battler.name; }
  /** Species base stats (Beat Up). */
  get baseStats() { return this.battler.baseSpecies.baseStats; }
  get level() { return this.battler.level; }
  get hp() { return this.battler.hp; }
  get maxHp() { return this.battler.maxHp; }
  get types() { return this.battler.types; }
  /** The type it Terastallized into ('STELLAR' too), or null. */
  get teraType() { return this.battler.teraType; }
  get ability() { return this.battler.ability; }
  get passive() { return this.battler.passive; }
  /** Held item id ('kings_rock') or null. */
  get item() { return this.battler.item; }
  get holdEffect() { return this.battler.holdEffect; }
  get holdParam() { return this.battler.holdParam; }
  /** Upper-snake nature key (null in Gen 1–2). */
  get nature() { return this.battler.nature; }
  /** Knock Off took its item this battle. */
  get knockedOff() { return this.battler.battleData.knockedOff; }
  /** The last held item it used up this battle (Recycle). */
  get usedItem() { return this.battler.battleData.usedItem; }
  get status() { return this.battler.status; }
  get statusTurns() { return this.battler.statusTurns; }
  get stats() { return this.battler.stats; }
  get fainted() { return this.battler.isFainted(); }
  get moveIds() { return this.battler.moves.map(m => m.id); }
  /** Moves with PP, by slot (Disable, Encore, Spite). */
  get moveSlots() { return this.battler.moves.map(m => ({ id: m.id, pp: m.pp, maxPp: m.maxPp })); }
  /** The move it last used; null after a lost turn or a switch. */
  get lastMoveId() { return this.battler.summon.lastMoveId; }
  /** Gen 3 Mirror Move: the last MIRROR_MOVE-flagged move another battler used on it. */
  get lastTakenMoveId() { return this.battler.summon.lastTakenMoveId; }
  get turnsOnField() { return this.battler.summon.turnsOnField; }
  /** It switched in this turn (pokeemerald isFirstTurn == 2; Speed Boost). */
  get isFirstTurn() { return this.battler.summon.firstTurn >= 2; }
  /** Battle form (Castform's 'SUNNY' …), null for the normal form. */
  get form() { return this.battler.summon.form ?? null; }
  /** kg (Low Kick). */
  get weight() { return this.battler.species.weight ?? 0; }
  get friendship() { return this.battler.friendship; }
  get gender() { return this.battler.gender; }
  /** IVs (Gen 1/2: DVs) by camelCase stat (Hidden Power). */
  get ivs() {
    const iv = this.battler.ivs;
    return {
      hp: iv[STATS.HP], attack: iv[STATS.ATTACK], defense: iv[STATS.DEFENSE],
      speed: iv[STATS.SPEED], spAttack: iv[STATS.SPECIAL_ATTACK], spDefense: iv[STATS.SPECIAL_DEFENSE],
    };
  }
  /** Battler indexes that damaged this battler this turn (Revenge). */
  get hitThisTurnBy() { return this.battler.turn.hitBy; }
  /** Type of the last move that damaged it while on the field (Conversion 2). */
  get lastHitMoveType() { return this.battler.summon.lastHitMoveType; }
  get actedThisTurn() { return this.battler.turn.acted; }
  /** Last physical / special move hit taken this turn and its dealer (Counter, Mirror Coat). */
  get turnDamage() { return { ...this.battler.turn.moveDamage }; }

  get stages() {
    const stages = { ...this.battler.stages };
    if (this.battler.generation === 1) stages.special = stages.spAttack;
    return stages;
  }

  hasTag(tag) { return this.battler.hasTag(tag); }
  getTag(tag) { return this.battler.getTag(tag); }
}

/**
 * The cached view for a battler.
 * @param {import('./Battler.js').default} battler
 * @returns {BattlerView}
 */
export function viewOf(battler) {
  if (!battler._view) Object.defineProperty(battler, '_view', { value: new BattlerView(battler), enumerable: false });
  return battler._view;
}
