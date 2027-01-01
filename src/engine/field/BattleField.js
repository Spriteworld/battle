import { SIDE, VOLATILE, battlerIndexOf, sideOfIndex, slotOfIndex, compareFieldIndex, isAdjacentIndex } from '@spriteworld/data';

/**
 * Field positions: battlerIndex = slot * 2 + side (pokeemerald's battler ids).
 *   0 player slot 0, 1 enemy slot 0, 2 player slot 1, 3 enemy slot 1.
 * When the sides have different slot counts the indexes have gaps (a 1v5 horde is 0 against
 * 1, 3, 5, 7, 9). Decode an index only with these helpers, never with `% 2` / `>> 1`. They live in
 * data (`battleEnums.js`), so the engine, data's attrs and FakeBattleContext share one definition.
 */
export { battlerIndexOf, sideOfIndex, slotOfIndex, positionOf, compareFieldIndex } from '@spriteworld/data';

// ─── Field order ────────────────────────────────────────────────────────────

/**
 * Field order: slot by slot, the player's battler before the enemy's (pokeemerald's battler-id
 * loops: `for (battler = 0; battler < gBattlersCount; battler++)`). It decides "each battler in
 * turn" effects and every speed tie broken by position: Damp, Uproar wake-ups, end-of-turn and
 * switch-in effects, spread-move hit order. Every such sort uses these comparators, so the order
 * is the same everywhere and stays well-defined when the indexes have gaps.
 */
/** Battlers in field order. */
export const byFieldOrder = (a, b) => compareFieldIndex(a.battlerIndex, b.battlerIndex);
/** Gen 2 order: the player's battlers, then the enemy's, each by slot (pokecrystal SetPlayerTurn / SetEnemyTurn). */
export const byPlayerFirst = (a, b) => sideOfIndex(a.battlerIndex) - sideOfIndex(b.battlerIndex)
  || slotOfIndex(a.battlerIndex) - slotOfIndex(b.battlerIndex);

/** Tags that end when their source leaves the field. */
const HOLD_TAGS = [VOLATILE.BOUND, VOLATILE.TRAPPED, VOLATILE.INFATUATED, VOLATILE.OCTOLOCK, VOLATILE.SKY_DROPPED, VOLATILE.SYRUP_BOMB];

/**
 * Volatiles Baton Pass hands on (pokeemerald SwitchInClearSetData: confusion, Focus Energy,
 * Substitute, Mean Look, Curse, Leech Seed, Lock-On, Perish Song, Ingrain, Mud / Water Sport).
 */
export const BATON_PASS_TAGS = [
  VOLATILE.CONFUSED, VOLATILE.FOCUS_ENERGY, VOLATILE.SUBSTITUTE, VOLATILE.TRAPPED, VOLATILE.CURSED,
  VOLATILE.SEEDED, VOLATILE.LOCK_ON, VOLATILE.PERISH_SONG, VOLATILE.INGRAIN, VOLATILE.MUD_SPORT,
  VOLATILE.WATER_SPORT,
  VOLATILE.AQUA_RING, VOLATILE.MAGNET_RISE, VOLATILE.EMBARGO, VOLATILE.HEAL_BLOCK, VOLATILE.GASTRO_ACID,
  VOLATILE.POWER_TRICK, VOLATILE.TELEKINESIS, VOLATILE.LASER_FOCUS, VOLATILE.DRAGON_CHEER,
];

/** Both sides plus field-wide state: weather, terrain and slot effects. */
export default class BattleField {
  /**
   * @param {import('./BattleSide.js').default[]} sides
   * @param {{adjacency?: 'all'|'line'}} [opts] - the format's adjacency (data FORMAT_LAYOUT)
   */
  constructor(sides, { adjacency = 'all' } = {}) {
    this.sides = sides;
    for (const side of sides) side.field = this;
    /** `all`, or `line` (triples): see `isAdjacent`. */
    this.adjacency = adjacency;
    this.weather = null;
    /** Battle background (BATTLE_TERRAIN key) for Secret Power / Camouflage / Nature Power. */
    this.terrain = null;
    /**
     * Effects tied to a field position, not a battler: battlerIndex → { SIDE_CONDITION key → state }
     * (Future Sight / Doom Desire, Wish). See BattleContext.addSlotEffect.
     */
    this.slotEffects = {};
    /** Rooms, Gravity, terrains …: FIELD_CONDITION key → `{ turns }` (BattleContext.addFieldCondition). */
    this.conditions = {};
  }

  get player() { return this.sides[SIDE.PLAYER]; }
  get enemy() { return this.sides[SIDE.ENEMY]; }

  /** Battler at a field position, or null. */
  battler(battlerIndex) {
    if (!(battlerIndex >= 0)) return null;
    return this.sides[sideOfIndex(battlerIndex)].active(slotOfIndex(battlerIndex)) ?? null;
  }

  /** The most slots either side has. */
  get slotCount() {
    return Math.max(...this.sides.map(s => s.slots.length));
  }

  /** Active non-fainted battlers in field order (see `byFieldOrder`). */
  activeBattlers() {
    const out = [];
    for (let slot = 0; slot < this.slotCount; slot++) {
      for (const side of this.sides) {
        const b = slot < side.slots.length ? side.active(slot) : null;
        if (b && !b.isFainted()) out.push(b);
      }
    }
    return out;
  }

  /**
   * Whether two battlers are adjacent: in a `line` (triple) only neighbouring allies and the foes facing
   * them (data `isAdjacentIndex`); otherwise everyone but the battler itself. By position, so a Shift
   * changes it.
   */
  isAdjacent(a, b) {
    return isAdjacentIndex(a.battlerIndex, b.battlerIndex, this.adjacency, this.slotCount);
  }

  /** Active foes adjacent to a battler (all of them outside triples). */
  adjacentOpponentsOf(battler) {
    return this.opponentsOf(battler).filter(b => this.isAdjacent(battler, b));
  }

  /** Active allies adjacent to a battler. */
  adjacentAlliesOf(battler) {
    return this.alliesOf(battler).filter(b => this.isAdjacent(battler, b));
  }

  opponentsOf(battler) {
    return this.sides[1 - battler.side.index].activeBattlers();
  }

  alliesOf(battler) {
    return battler.side.activeBattlers().filter(b => b !== battler);
  }

  /**
   * Put a party member into a slot.
   * `batonPass`: the newcomer keeps the stat stages and BATON_PASS_TAGS of the battler it
   * replaces, and foes that one trapped or locked on to stay so (they now mean the newcomer).
   * `substitute`: the substitute Shed Tail leaves for it.
   */
  place(side, slot, partyIndex, { batonPass = false, substitute = null } = {}) {
    const prev = side.active(slot);
    let passed = null;
    if (prev) {
      if (batonPass) {
        passed = {
          stages: { ...prev.summon.stages },
          tags: Object.fromEntries(BATON_PASS_TAGS.filter(t => t in prev.summon.tags).map(t => [t, prev.summon.tags[t]])),
        };
      }
      this.releaseHolds(prev, { batonPass });
      prev.battlerIndex = -1;
      prev.resetSummonData();
    }
    side.slots[slot] = partyIndex;
    const b = side.party[partyIndex];
    b.battlerIndex = battlerIndexOf(side.index, slot);
    b.resetSummonData();
    b.resetTurnData();
    if (passed) {
      Object.assign(b.summon.stages, passed.stages);
      Object.assign(b.summon.tags, passed.tags);
    }
    if (substitute) b.summon.tags[VOLATILE.SUBSTITUTE] = { ...substitute };
    this.trackParticipants(b);
    return b;
  }

  /**
   * EXP participants (pokeemerald gSentPokesToOpponent, pokered wPartyGainExpFlags): a foe coming in has
   * faced the player Pokémon on the field right now; a player Pokémon coming in has faced every foe on
   * the field. Leaving doesn't remove a Pokémon; the EXP split only counts living ones.
   */
  trackParticipants(b) {
    const [player, enemy] = this.sides;
    if (b.side === enemy) {
      b.summon.participants = new Set(player.activeBattlers().filter(p => !p.isFainted()).map(p => p.partyIndex));
    } else {
      for (const e of enemy.activeBattlers()) e.summon.participants.add(b.partyIndex);
    }
  }

  /**
   * Swap two slots of a side (a triple's Shift and auto-centring). Either slot may be empty. The
   * Pokémon keep everything (tags, stages, turn data); their battlerIndexes swap, and every stored
   * reference to either index (tag `sourceIndex` / `targetIndex`, Synchronize, this turn's hit
   * records, side conditions) is swapped too, so effects follow the Pokémon (Showdown swaps the
   * Pokémon objects). Slot effects (Future Sight, Wish) stay with the position.
   * @returns {{a:number, b:number}} the two battlerIndexes
   */
  swapSlots(side, slotA, slotB) {
    const a = battlerIndexOf(side.index, slotA);
    const b = battlerIndexOf(side.index, slotB);
    const pa = side.active(slotA);
    const pb = side.active(slotB);
    [side.slots[slotA], side.slots[slotB]] = [side.slots[slotB], side.slots[slotA]];
    if (pa) pa.battlerIndex = b;
    if (pb) pb.battlerIndex = a;
    const swap = i => (i === a ? b : i === b ? a : i);
    for (const s of this.sides) {
      for (const cond of Object.values(s.conditions)) if (cond && 'sourceIndex' in cond) cond.sourceIndex = swap(cond.sourceIndex);
      for (const m of s.slots.map((_, i) => s.active(i)).filter(Boolean)) {
        for (const tag of Object.values(m.summon.tags)) {
          if (!tag || typeof tag !== 'object') continue;
          if ('sourceIndex' in tag) tag.sourceIndex = swap(tag.sourceIndex);
          if ('targetIndex' in tag) tag.targetIndex = swap(tag.targetIndex);
        }
        if (m.summon.synchronize) m.summon.synchronize.sourceIndex = swap(m.summon.synchronize.sourceIndex);
        const t = m.turn;
        t.lastHitBy = swap(t.lastHitBy);
        t.hitBy = t.hitBy.map(swap);
        t.moveDamage.physicalBy = swap(t.moveDamage.physicalBy);
        t.moveDamage.specialBy = swap(t.moveDamage.specialBy);
        t.moveDamage.lastBy = swap(t.moveDamage.lastBy);
      }
    }
    return { a, b };
  }

  /** Empty a slot (after a faint). */
  vacate(side, slot) {
    const b = side.active(slot);
    if (b) {
      this.releaseHolds(b);
      b.battlerIndex = -1;
    }
    side.slots[slot] = -1;
  }

  /**
   * A battler leaving the field frees whoever it was binding (Wrap …), trapping (Mean Look) or
   * infatuating, ends a Gen 1 foe's partial-trap attacks aimed at it, and ends any Lock-On aimed at it (pokeemerald keeps that lock on the target,
   * so it never carries over to a replacement in the same slot).
   * Leech Seed stays: it keeps healing whoever is in the seeder's slot.
   * `onRelease(battler, tag)` (set by Battle) emits the removal event.
   */
  releaseHolds(source, { batonPass = false } = {}) {
    for (const b of this.activeBattlers()) {
      for (const tag of HOLD_TAGS) {
        if (batonPass && tag === VOLATILE.TRAPPED) continue;
        if (b !== source && b.getTag(tag)?.sourceIndex === source.battlerIndex) {
          delete b.summon.tags[tag];
          // Sky Drop's victim comes down with nobody holding it.
          if (tag === VOLATILE.SKY_DROPPED) delete b.summon.tags[VOLATILE.SEMI_INVULNERABLE];
          this.onRelease?.(b, tag);
        }
      }
      // Gen 1 partial trapping (pokered SendOutMon / EnemySendOut reset the foe's
      // USING_TRAPPING_MOVE bit): the binder lets go when its target leaves.
      if (b !== source && b.getTag(VOLATILE.BINDING)?.targetIndex === source.battlerIndex) {
        delete b.summon.tags[VOLATILE.BINDING];
        this.onRelease?.(b, VOLATILE.BINDING);
      }
      if (!batonPass && b !== source && b.getTag(VOLATILE.LOCK_ON)?.targetIndex === source.battlerIndex) {
        delete b.summon.tags[VOLATILE.LOCK_ON];
        this.onRelease?.(b, VOLATILE.LOCK_ON);
      }
    }
  }
}
