import BattleError from '../core/BattleError.js';
import Battler from './Battler.js';
import { resolveAi } from '../ai/presets.js';

/**
 * One side of the field: a party, its active slots and its owner.
 *
 * The player's side has one or more trainers (`config.player.trainers`; plain `player` is one trainer). With
 * one, it owns every slot; with several, trainer *i* owns slot *i* and its party is its own: a slot is refilled
 * only from its trainer's Pokémon. Each trainer is played by a human or by the AI (`controller`).
 */
export default class BattleSide {
  /**
   * @param {object} cfg
   * @param {number} cfg.index - SIDE.PLAYER (0) or SIDE.ENEMY (1)
   * @param {object[]} cfg.party - Battler specs (1–6; per trainer with `trainers`)
   * @param {boolean} [cfg.allowEmpty] - The party may be empty (the player's in a Safari battle)
   * @param {string} [cfg.name]
   * @param {string} [cfg.ai] - AI preset (ai/presets.js)
   * @param {string[]} [cfg.aiFlags] - Flags added to (or, with '-', removed from) the preset's
   * @param {boolean} [cfg.wild]
   * @param {object} [cfg.wildPartner] - A wild Pokémon beside the trainer's (enemy.wildPartner): last in `party`, on the
   *   field from the start, never on the trainer's bench
   * @param {Array<{id:string, name:string, controller:'human'|'ai', size:number}>} [cfg.trainers] - The side's
   *   trainers in slot order, each owning the next `size` party members
   * @param {boolean} [cfg.tagOwners] - Put `owner` (the trainer id) on requests (config.player.trainers given)
   * @param {number} slotCount - Slots on the field
   * @param {number|object} rules - The generation, or a withFeatures object (battle.rules)
   */
  constructor(cfg, slotCount, rules) {
    if (!Array.isArray(cfg.party) || (cfg.party.length === 0 && !cfg.allowEmpty)) throw new BattleError(`Side ${cfg.index}: party is empty`);
    if (!cfg.trainers && cfg.party.length > 6) throw new BattleError(`Side ${cfg.index}: party has more than 6 Pokémon`);
    this.index = cfg.index;
    this.name = cfg.name ?? null;
    this.ai = cfg.ai ?? (cfg.index === 0 ? null : 'random');
    /** The side's AI, resolved (ai/presets.js); null on the player side (each AI trainer has its own). */
    this.aiSpec = this.ai ? resolveAi(this.ai, cfg.aiFlags ?? []) : null;
    /** Switches the side's AI made in a row (the switch dampener, ai/switching.js). */
    this.aiSwitches = 0;
    /**
     * The enemy trainer's items (`enemy.items`, ai/trainerItems.js): ids in order, null once used. `aiItemsNo` is
     * how many it started with (pokeemerald itemsNo, kept as items are used).
     */
    this.aiItems = [...(cfg.items ?? [])];
    this.aiItemsNo = this.aiItems.length;
    this.wild = !!cfg.wild;
    this.trainerClass = cfg.trainerClass ?? null;
    /** The side's trainers (player side), in slot order; null for the enemy. */
    this.trainers = cfg.trainers ? cfg.trainers.map(({ id, name, controller, ai, aiFlags }) => ({
      id, name, controller, ai: ai ?? 'random', aiSpec: resolveAi(ai ?? 'random', aiFlags ?? [], `trainer ${id}`),
    })) : null;
    this.tagOwners = !!cfg.tagOwners;
    const owners = (cfg.trainers ?? []).flatMap(t => Array(t.size).fill(t.id));
    this.party = [...cfg.party, ...(cfg.wildPartner ? [cfg.wildPartner] : [])].map((spec, i) => {
      const b = new Battler(spec, rules);
      b.side = this;
      b.partyIndex = i;
      b.wild = this.wild || i >= cfg.party.length;
      /** The id of the trainer it belongs to (player side), or null. */
      b.owner = owners[i] ?? null;
      return b;
    });
    /** Party index per active slot, or -1 when the slot is empty. */
    this.slots = new Array(slotCount).fill(-1);
    /**
     * Side conditions by SIDE_CONDITION key: REFLECT / LIGHT_SCREEN / MIST / SAFEGUARD `{turns}`,
     * SPIKES `{layers}`.
     */
    this.conditions = {};
    /** Wild-battle escape attempts (player side). */
    this.runAttempts = 0;
    /** Who has Terastallized this battle: trainer ids (several trainers), '' for the side's one trainer. */
    this.teraUsed = new Set();
  }

  get isPlayer() {
    return this.index === 0;
  }

  /** The wild Pokémon fighting beside the enemy trainer's (enemy.wildPartner), or null. */
  get wildPartner() {
    return this.wild ? null : this.party.find(b => b.wild) ?? null;
  }

  /** Battler in a slot, or null. */
  active(slot) {
    const i = this.slots[slot];
    return i >= 0 ? this.party[i] : null;
  }

  /** Active, non-fainted battlers. */
  activeBattlers() {
    return this.slots.map((_, s) => this.active(s)).filter(b => b && !b.isFainted());
  }

  /**
   * Party members that can be sent in (not fainted, not caught, not on the field). With `slot`, only the
   * Pokémon of the trainer owning it (several trainers on the side). A trainer beside a wild Pokémon has slot 0 only.
   */
  benchable(slot = null) {
    const owner = slot !== null && this.trainers?.length > 1 ? this.trainerOf(slot).id : null;
    if (slot > 0 && this.wildPartner) return [];
    return this.party.filter(b => b !== this.wildPartner && !b.isFainted() && !b.caught && !b.isActive() && (owner === null || b.owner === owner));
  }

  /**
   * Whether any party member can still fight (a horde Pokémon caught mid-battle can't; a fainted raid Pokémon
   * waiting to be revived still counts).
   */
  hasUsable() {
    return this.party.some(b => (!b.isFainted() || b.reviveTurn != null) && !b.caught);
  }

  /** The trainer owning a slot: the only one, or trainer `slot` when there are several. Null on the enemy side. */
  trainerOf(slot) {
    if (!this.trainers) return null;
    return this.trainers.length === 1 ? this.trainers[0] : this.trainers[slot] ?? null;
  }

  /** A trainer by id, or null. */
  trainer(id) {
    return this.trainers?.find(t => t.id === id) ?? null;
  }

  /** Whether a player slot is played by the AI (its trainer's `controller` is 'ai'). */
  isAi(slot) {
    return this.trainerOf(slot)?.controller === 'ai';
  }

  /** Whether a party member belongs to an AI-controlled trainer. */
  isAiOwned(b) {
    return this.trainer(b.owner)?.controller === 'ai';
  }

  /** `{ owner }` for a request entry when the side tags owners, else `{}`. */
  ownerTag(slotOrBattler) {
    if (!this.tagOwners) return {};
    const id = typeof slotOrBattler === 'number' ? this.trainerOf(slotOrBattler)?.id : slotOrBattler.owner;
    return id != null ? { owner: id } : {};
  }
}
