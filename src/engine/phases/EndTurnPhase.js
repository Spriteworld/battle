import { lowHpLine } from '../field/trainerLines.js';
import {
  Mechanics, Abilities, STATUS, VOLATILE, WEATHER, SIDE_CONDITION, FIELD_CONDITION, MOVE_FLAG, hasFlag, getMoveDef, applyDamageRandom,
} from '@spriteworld/data';
import Phase from '../core/Phase.js';
import ReplaceFaintedPhase from './ReplaceFaintedPhase.js';
import { viewOf } from '../field/BattlerView.js';
import { runAbility } from '../abilities/abilities.js';
import { endTurnItem, gen2EndTurnItems, focusBand } from '../items/heldItems.js';
import { trapMoveName } from '../core/BattleContext.js';
import { WEATHER_TEXT, moveName } from '../text/messages.js';
import { hitSubstitute } from '../moves/substitute.js';
import { rollDamageFor } from '../moves/damage.js';
import { statusDamage, hasFrostbite, drainLeechSeed } from './residuals.js';
import { byFieldOrder, byPlayerFirst, compareFieldIndex } from '../field/BattleField.js';

/** Types that take no sandstorm / hail / volcanic ash damage. */
const WEATHER_IMMUNE_TYPES = {
  [WEATHER.SANDSTORM]: ['ROCK', 'GROUND', 'STEEL'],
  [WEATHER.HAIL]: ['ICE'],
  [WEATHER.ASH]: ['FIRE'],
};
const WEATHER_DAMAGE_TEXT = { [WEATHER.SANDSTORM]: 'buffetedBySand', [WEATHER.HAIL]: 'peltedByHail', [WEATHER.ASH]: 'hurtByAsh' };
/** Dig and Dive dodge weather damage. */
const WEATHER_SHELTER = new Set(['UNDERGROUND', 'UNDERWATER']);

/** Tags that last until the end of the turn they were set. */
const TURN_TAGS = [
  VOLATILE.FLINCHED, VOLATILE.PROTECTED, VOLATILE.ENDURING, VOLATILE.HELPING_HAND,
  VOLATILE.FOLLOW_ME, VOLATILE.MAGIC_COAT, VOLATILE.SNATCH,
  VOLATILE.POWDER, VOLATILE.ELECTRIFIED, VOLATILE.BEAK_BLAST, VOLATILE.SHELL_TRAP,
];

/** Timed side conditions, in pokeemerald's countdown order. */
const TIMED_CONDITIONS = [SIDE_CONDITION.REFLECT, SIDE_CONDITION.LIGHT_SCREEN, SIDE_CONDITION.MIST, SIDE_CONDITION.SAFEGUARD,
  SIDE_CONDITION.TAILWIND, SIDE_CONDITION.LUCKY_CHANT, SIDE_CONDITION.AURORA_VEIL,
  SIDE_CONDITION.RAINBOW, SIDE_CONDITION.SEA_OF_FIRE, SIDE_CONDITION.SWAMP,
  SIDE_CONDITION.WIDE_GUARD, SIDE_CONDITION.QUICK_GUARD, SIDE_CONDITION.CRAFTY_SHIELD, SIDE_CONDITION.MAT_BLOCK,
];

/** Tags with a `turns` countdown that end silently (Lock-On, Charge, Laser Focus, Throat Chop). */
const COUNTDOWN_TAGS = [VOLATILE.LOCK_ON, VOLATILE.CHARGED, VOLATILE.LASER_FOCUS, VOLATILE.THROAT_CHOP];
/** Gen 4+ tags with a `turns` countdown and a text when they end. */
const TIMED_TAGS = [VOLATILE.MAGNET_RISE, VOLATILE.TELEKINESIS, VOLATILE.EMBARGO, VOLATILE.HEAL_BLOCK];

/**
 * End of turn, in pokeemerald's order (battle_util DoFieldEndTurnEffects, then
 * DoBattlerEndTurnEffects for each battler by speed):
 * 1. Side conditions count down (Reflect, Light Screen, Mist, Safeguard), then Wish (ENDTURN_WISH).
 * 2. Weather: countdown or "continues" text, then sandstorm / hail / ash damage (ash can burn too).
 * 3. Per battler: Ingrain, abilities, held items (ENDTURN_ITEMS1), Leech Seed, poison / Toxic,
 *    burn, Nightmare, Curse, binding damage, Uproar, Disable, Encore, Lock-On / Charge countdowns,
 *    Taunt, Yawn, held items again (ENDTURN_ITEMS2), Gen 2 thaw.
 * 4. Future Sight / Doom Desire land, then Perish Song counts (HandleWishPerishSongOnTurnEnd).
 *    Gen 2 lands Future Sight first of all (pokecrystal HandleBetweenTurnEffects).
 *    Gen 4+: Octolock's drops, then the rooms, Gravity and the terrains count down.
 * 5. One-turn tags (flinch, Protect, Endure, Helping Hand) end; turnsOnField counts up.
 * 6. ReplaceFaintedPhase (after any residual faints): `turn:end` and slot refills.
 *
 * Gen 1/2: poison, burn, Leech Seed, Nightmare and Curse come after each action instead
 * (ResidualPhase); binding damage, weather and the rest stay here.
 * Gen 2 held items (Leftovers, Mysteryberry, then the berries) come after Perish Song.
 */
export default class EndTurnPhase extends Phase {
  static key = 'EndTurn';

  start(battle) {
    const order = byspeed(battle);
    const gen2 = battle.generation <= 2;
    if (gen2) this.futureAttacks(battle);
    this.sideConditions(battle);
    this.wishes(battle, order);
    this.weather(battle, order);
    for (const b of order) this.residuals(battle, b);
    if (!gen2) this.futureAttacks(battle);
    for (const b of order) this.perishSong(battle, b);
    for (const b of order) this.octolock(battle, b);
    for (const b of order) this.syrupBomb(battle, b);
    this.fieldConditions(battle);
    // pokecrystal: Leftovers, Mysteryberry, then the healing items, after Perish Song.
    if (gen2) gen2EndTurnItems(battle, playerFirst(battle));

    for (const b of battle.field.activeBattlers()) {
      for (const tag of TURN_TAGS) battle.ctx.removeTag(viewOf(b), tag, { silent: true });
      this.endRoost(battle, b);
      b.summon.turnsOnField += 1;
    }
    // The enemy trainer's `lastLowHp` line after weather and residual damage (field/trainerLines.js).
    lowHpLine(battle);
    battle.queue.add(new ReplaceFaintedPhase());
  }

  // ─── Uproar ───────────────────────────────────────────────────────────────

  /**
   * pokeemerald ENDTURN_UPROAR: every sleeper on the field wakes up (Soundproof excepted), then
   * the uproar counts down. It ends early when its user lost its turn.
   */
  uproar(battle, b) {
    const ctx = battle.ctx;
    const v = viewOf(b);
    const sleepers = battle.field.activeBattlers()
      .filter(o => !o.isFainted() && o.status === STATUS.SLEEP && !o.hasAbility('SOUNDPROOF'))
      .sort(byFieldOrder);
    for (const o of sleepers) {
      ctx.cureStatus(viewOf(o), { silent: true });
      ctx.removeTag(viewOf(o), VOLATILE.NIGHTMARE, { silent: true });
      ctx.message('wokeUpInUproar', { pokemon: viewOf(o) });
    }
    const tag = b.getTag(VOLATILE.UPROAR);
    const turns = tag.turns - 1;
    if (b.turn.cancelled || turns <= 0) {
      ctx.removeTag(v, VOLATILE.UPROAR, { silent: true });
      ctx.message('calmedDown', { pokemon: v });
    } else {
      ctx.updateTag(v, VOLATILE.UPROAR, { ...tag, turns });
      ctx.message('makingUproar', { pokemon: v });
    }
  }

  // ─── Side conditions ──────────────────────────────────────────────────────

  sideConditions(battle) {
    for (const cond of TIMED_CONDITIONS) {
      for (const side of battle.field.sides) {
        const c = side.conditions[cond];
        if (!c || c.turns == null) continue;
        c.turns -= 1;
        if (c.turns <= 0) battle.ctx.removeSideCondition(side.index, cond);
      }
    }
  }

  // ─── Gen 4+ moves ─────────────────────────────────────────────────────────

  /** The rooms, Gravity, the terrains, Ion Deluge and Fairy Lock count down. */
  fieldConditions(battle) {
    for (const [condition, state] of Object.entries(battle.field.conditions)) {
      if (state.turns == null) continue;
      state.turns -= 1;
      if (state.turns <= 0) battle.ctx.removeFieldCondition(condition);
    }
  }

  /** Octolock: Defense and Sp. Def fall a stage each turn. */
  octolock(battle, b) {
    const hold = b.getTag(VOLATILE.OCTOLOCK);
    if (!hold || b.isFainted() || !b.isActive()) return;
    const holder = battle.ctx.battler(hold.sourceIndex);
    battle.ctx.changeStatStages(viewOf(b), { defense: -1, spDefense: -1 }, holder ? { source: holder } : {});
  }

  /** Syrup Bomb: Speed falls a stage each turn, for three turns or until its user leaves (HOLD_TAGS). */
  syrupBomb(battle, b) {
    const syrup = b.getTag(VOLATILE.SYRUP_BOMB);
    if (!syrup || b.isFainted() || !b.isActive()) return;
    const source = battle.ctx.battler(syrup.sourceIndex);
    battle.ctx.changeStatStages(viewOf(b), { speed: -1 }, source ? { source } : {});
    if (syrup.turns > 1) battle.ctx.updateTag(viewOf(b), VOLATILE.SYRUP_BOMB, { ...syrup, turns: syrup.turns - 1 });
    else battle.ctx.removeTag(viewOf(b), VOLATILE.SYRUP_BOMB, { silent: true });
  }

  /** Roost: the Flying type comes back, unless something else changed the types since. */
  endRoost(battle, b) {
    const roost = b.getTag(VOLATILE.ROOSTING);
    if (!roost) return;
    battle.ctx.removeTag(viewOf(b), VOLATILE.ROOSTING, { silent: true });
    const without = roost.types.filter(t => t !== 'FLYING');
    if (b.types.join() === (without.join() || 'NORMAL')) battle.ctx.setTypes(viewOf(b), roost.types, { silent: true });
  }

  /** Sea of Fire (1/8, Fire types excepted), then Grassy Terrain (1/16 back to whatever stands on the ground). */
  fieldResiduals(battle, b) {
    const { ctx } = battle;
    const v = viewOf(b);
    if (b.side.conditions[SIDE_CONDITION.SEA_OF_FIRE] && !b.types.includes('FIRE') && !b.hasAbility('MAGIC_GUARD')) {
      ctx.message('hurtBySeaOfFire', { pokemon: v });
      ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 8)), { cause: 'seaOfFire' });
    }
    if (b.isFainted() || b.hp >= b.maxHp || b.hasTag(VOLATILE.HEAL_BLOCK)) return;
    if (ctx.fieldTerrain === FIELD_CONDITION.GRASSY_TERRAIN && ctx.isGrounded(v) && !b.hasTag(VOLATILE.SEMI_INVULNERABLE)) {
      ctx.message('grassyTerrainHealed', { pokemon: v });
      ctx.heal(v, Math.max(1, Math.floor(b.maxHp / 16)), { cause: 'grassyTerrain', silent: true });
    }
  }

  // ─── Slot effects: Wish, Future Sight ─────────────────────────────────────

  /**
   * pokeemerald ENDTURN_WISH, in turn order: the counter runs down even on an empty slot; when it
   * reaches 0, whoever is there heals maxHP/2, through a Substitute.
   */
  wishes(battle, order) {
    const ctx = battle.ctx;
    const indices = Object.keys(battle.field.slotEffects).map(Number);
    const ranked = [...order.map(b => b.battlerIndex), ...indices.filter(i => !order.some(b => b.battlerIndex === i))];
    for (const index of ranked) {
      const wish = ctx.slotEffect(index, SIDE_CONDITION.WISH);
      if (!wish || --wish.turns > 0) continue;
      ctx.removeSlotEffect(index, SIDE_CONDITION.WISH);
      const b = battle.field.battler(index);
      if (!b || b.isFainted()) continue;
      const v = viewOf(b);
      ctx.message('wishCameTrue', { pokemon: wish.sourceName });
      if (b.hp >= b.maxHp || b.hasTag(VOLATILE.HEAL_BLOCK)) {
        ctx.message('hpFull', { pokemon: v });
        continue;
      }
      ctx.heal(v, Math.max(1, Math.floor(b.maxHp / 2)), { cause: 'wish' });
      ctx.message('regainedHealth', { pokemon: v });
    }
  }

  /**
   * Future Sight / Doom Desire (pokeemerald HandleWishPerishSongOnTurnEnd state 0), by battler
   * index. An empty or fainted slot holds its counter. When it reaches 0 the attack rolls
   * accuracy (Fly / Dig dodge it; Protect does not, the moves have no PROTECT flag), then deals the stored damage × the random factor:
   * no crit, STAB or type (it hits Dark types), into a Substitute, held by Endure.
   */
  futureAttacks(battle) {
    const ctx = battle.ctx;
    const gen = battle.generation;
    const indices = Object.keys(battle.field.slotEffects).map(Number).sort(compareFieldIndex);
    for (const index of indices) {
      const fx = ctx.slotEffect(index, SIDE_CONDITION.FUTURE_SIGHT);
      const target = battle.field.battler(index);
      if (!fx || !target || target.isFainted() || --fx.turns > 0) continue;
      ctx.removeSlotEffect(index, SIDE_CONDITION.FUTURE_SIGHT);
      const move = getMoveDef(fx.moveId, battle.rules);
      const tv = viewOf(target);
      if (gen <= 2) ctx.message('hitByFutureSight', { pokemon: tv });
      else ctx.message('tookFutureAttack', { pokemon: tv, move: moveName(move) });

      const attacker = fx.sourceIndex == null ? null : battle.field.battler(fx.sourceIndex);
      if (!this.futureAttackHits(battle, attacker, target, move)) {
        battle.emit('move:miss', { battlerIndex: fx.sourceIndex, target: index, moveId: move.id });
        if (gen <= 2 && fx.sourceName) battle.message('attackMissed', { user: fx.sourceName });
        else battle.message('butItFailed');
        continue;
      }

      const roll = rollDamageFor(battle);
      let dmg = applyDamageRandom(fx.damage, roll, gen);
      battle.emit('move:hit', { battlerIndex: fx.sourceIndex, target: index, moveId: move.id, moveType: move.type, crit: false, effectiveness: 1 });
      const sub = target.getTag(VOLATILE.SUBSTITUTE);
      if (sub?.hp > 0) {
        hitSubstitute(battle, target, sub, dmg);
        continue;
      }
      // pokeemerald Cmd_adjustnormaldamage2: Endure, then Focus Band.
      const endured = dmg >= target.hp && target.hasTag(VOLATILE.ENDURING);
      const hungOn = !endured ? focusBand(battle, target, dmg) : null;
      if (endured || hungOn) dmg = target.hp - 1;
      ctx.damage(tv, dmg, { cause: 'futureSight', source: attacker ? viewOf(attacker) : undefined });
      if (endured) battle.message('endured', { pokemon: battle.nameOf(target) });
      if (hungOn) ctx.message(hungOn.key, hungOn.params);
    }
  }

  /** pokeemerald Cmd_accuracycheck with the stored move: Protect (flag-gated), semi-invulnerable, then the roll. */
  futureAttackHits(battle, attacker, target, move) {
    if (target.hasTag(VOLATILE.PROTECTED) && hasFlag(move, MOVE_FLAG.PROTECT)) return false;
    if (target.hasTag(VOLATILE.SEMI_INVULNERABLE)) return false;
    return Mechanics.rollHit({
      accuracy: move.accuracy,
      accStage: attacker?.stages.accuracy ?? 0,
      evaStage: target.hasTag(VOLATILE.FORESIGHT) ? 0 : target.stages.evasion,
      moveType: move.type,
      moveCategory: move.category,
      moveEffect: move.effect,
      moveId: move.id,
      weather: battle.ctx.weather,
      attackerAbility: attacker?.abilityKeys ?? null,
      attackerHoldEffect: attacker?.holdEffect ?? null,
      defenderAbility: target.abilityKeys,
      defenderHoldEffect: target.holdEffect,
      defenderHoldParam: target.holdParam,
    }, battle.rng.port('accuracy'), battle.rules);
  }

  // ─── Weather ──────────────────────────────────────────────────────────────

  weather(battle, order) {
    const field = battle.field;
    const weather = field.weather;
    const text = WEATHER_TEXT[weather];
    if (!weather || !text) return;

    if (field.weatherTurns != null) {
      field.weatherTurns -= 1;
      if (field.weatherTurns <= 0) {
        field.weather = null;
        field.weatherTurns = null;
        battle.emit('weather:end', { weather });
        battle.message(text[2]);
        return;
      }
    }
    battle.emit('weather:tick', { weather, turns: field.weatherTurns ?? null });
    battle.message(text[1]);

    const immune = WEATHER_IMMUNE_TYPES[weather];
    // Cloud Nine / Air Lock: the weather runs on but does nothing (pokeemerald WEATHER_HAS_EFFECT).
    if (!immune || !battle.ctx.weather) return;
    for (const b of order) {
      if (b.isFainted() || b.types.some(t => immune.includes(t))) continue;
      if (battle.ghostVeiled && !b.side.isPlayer) continue; // pokefirered Cmd_weatherdamage
      if (WEATHER_SHELTER.has(b.getTag(VOLATILE.SEMI_INVULNERABLE)?.kind)) continue;
      // Safety Goggles (Gen 6 held item; pokeemerald-expansion HandleEndTurnWeatherDamage).
      if (b.holdEffect === 'SAFETY_GOGGLES') continue;
      // Sand Veil (abilityGen 4), Ice Body, Snow Cloak, Overcoat, Sand Rush / Force, Magic Guard.
      if (battle.features.abilities && Abilities.abilityBlocks(b.abilityKeys, { weatherDamage: weather }, battle.rules)) continue;
      const v = viewOf(b);
      battle.ctx.message(WEATHER_DAMAGE_TEXT[weather], { pokemon: v });
      battle.ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 16)), { cause: 'weather' });
      if (weather === WEATHER.ASH && !b.isFainted() && !b.status && battle.rng.int(100, 'ashBurn') < Mechanics.ASH_BURN_CHANCE) {
        battle.ctx.trySetStatus(v, STATUS.BURN);
      }
    }
  }

  // ─── Per-battler residuals ────────────────────────────────────────────────

  residuals(battle, b) {
    const ctx = battle.ctx;
    const gen = battle.generation;
    const v = viewOf(b);
    const alive = () => !b.isFainted() && b.isActive();
    if (gen >= 3) this.damageResiduals(battle, b);
    else if (alive() && b.hasTag(VOLATILE.NIGHTMARE) && b.status !== STATUS.SLEEP) ctx.removeTag(v, VOLATILE.NIGHTMARE, { silent: true });
    this.countdowns(battle, b);
  }

  /** Gen 3+: Ingrain, Leech Seed, poison / Toxic, burn, Nightmare, Curse (Gen 1/2: ResidualPhase). */
  damageResiduals(battle, b) {
    const ctx = battle.ctx;
    const v = viewOf(b);
    const alive = () => !b.isFainted() && b.isActive();

    if (alive()) this.fieldResiduals(battle, b);
    const healable = !b.hasTag(VOLATILE.HEAL_BLOCK);
    if (alive() && healable && b.hasTag(VOLATILE.AQUA_RING) && b.hp < b.maxHp) {
      ctx.message('aquaRingHealed', { pokemon: v });
      ctx.heal(v, Math.max(1, Math.floor(b.maxHp / 16)), { cause: 'aquaRing', silent: true });
    }
    if (alive() && healable && b.hasTag(VOLATILE.INGRAIN) && b.hp < b.maxHp) {
      ctx.message('absorbedNutrients', { pokemon: v });
      ctx.heal(v, Math.max(1, Math.floor(b.maxHp / 16)), { cause: 'ingrain', silent: true });
    }

    // pokeemerald ENDTURN_ABILITIES: Rain Dish, Shed Skin, Speed Boost, Truant.
    if (alive()) runAbility(battle, 'endTurn', b);
    // ENDTURN_ITEMS1: Leftovers, HP / pinch berries, Leppa, status berries.
    if (alive()) endTurnItem(battle, b, false);

    if (alive() && b.hasTag(VOLATILE.SEEDED)) {
      const seeder = battle.field.battler(b.getTag(VOLATILE.SEEDED).sourceIndex);
      // pokeemerald ENDTURN_LEECHSEED: only while the seeder is still in battle.
      if (seeder && !seeder.isFainted()) drainLeechSeed(battle, b, seeder, Math.max(1, Math.floor(b.maxHp / 8)), { textFirst: true });
    }

    // Poison Heal (Gen 4): poison heals maxHP/8 instead (the Toxic counter still climbs).
    if (alive() && (b.status === STATUS.POISON || b.status === STATUS.TOXIC) && b.hasAbility('POISON_HEAL')) {
      if (b.status === STATUS.TOXIC) b.summon.toxicCounter = Math.min(15, b.summon.toxicCounter + 1);
      if (b.hp < b.maxHp) {
        ctx.showAbility(v, 'POISON_HEAL');
        ctx.message('restoredHpALittle', { pokemon: v, ability: 'POISON_HEAL' });
        ctx.heal(v, Math.max(1, Math.floor(b.maxHp / 8)), { cause: 'ability', silent: true });
      }
    } else if (alive() && (b.status === STATUS.POISON || b.status === STATUS.TOXIC)) {
      const dmg = statusDamage(battle, b);
      ctx.message('hurtByPoison', { pokemon: v });
      ctx.damage(v, dmg, { cause: 'poison' });
    }

    if (alive() && b.status === STATUS.BURN) {
      ctx.message('hurtByBurn', { pokemon: v });
      const burn = statusDamage(battle, b);
      // Heatproof (Gen 4) halves it.
      ctx.damage(v, b.hasAbility('HEATPROOF') ? Math.max(1, Math.floor(burn / 2)) : burn, { cause: 'burn' });
    }

    if (alive() && hasFrostbite(battle, b)) {
      ctx.message('hurtByFrostbite', { pokemon: v });
      ctx.damage(v, statusDamage(battle, b), { cause: 'frostbite' });
    }

    if (alive() && b.hasTag(VOLATILE.NIGHTMARE)) {
      if (b.status === STATUS.SLEEP) {
        ctx.message('lockedInNightmare', { pokemon: v });
        ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 4)), { cause: 'nightmare' });
      } else {
        ctx.removeTag(v, VOLATILE.NIGHTMARE, { silent: true });
      }
    }

    if (alive() && b.hasTag(VOLATILE.CURSED)) {
      ctx.message('afflictedByCurse', { pokemon: v });
      ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 4)), { cause: 'curse' });
    }

    if (alive() && b.hasTag(VOLATILE.SALT_CURED) && !b.hasAbility('MAGIC_GUARD')) {
      const soaked = b.types.some(t => ['WATER', 'STEEL'].includes(String(t).toUpperCase()));
      ctx.message('hurtBySaltCure', { pokemon: v });
      ctx.damage(v, Math.max(1, Math.floor(b.maxHp / (soaked ? 4 : 8))), { cause: 'saltCure' });
    }
  }

  /** Binding damage, Uproar, Disable / Encore / Lock-On / Taunt / Yawn countdowns, Gen 2 thaw. */
  countdowns(battle, b) {
    const ctx = battle.ctx;
    const gen = battle.generation;
    const v = viewOf(b);
    const alive = () => !b.isFainted() && b.isActive();

    if (alive() && b.hasTag(VOLATILE.BOUND)) {
      const tag = b.getTag(VOLATILE.BOUND);
      tag.turns -= 1;
      if (tag.turns <= 0) {
        ctx.removeTag(v, VOLATILE.BOUND);
      } else {
        ctx.message('hurtByTrap', { pokemon: v, move: trapMoveName(tag, gen) });
        ctx.damage(v, Math.max(1, Math.floor(b.maxHp / (gen >= 6 ? 8 : 16))), { cause: 'bind' });
      }
    }

    // Gen 1 partial trapping ends after its last attack (pokered CheckNumAttacksLeft).
    if (b.getTag(VOLATILE.BINDING)?.left <= 0) ctx.removeTag(v, VOLATILE.BINDING, { silent: true });

    if (alive() && b.hasTag(VOLATILE.UPROAR)) this.uproar(battle, b);

    // Disable: ends silently if the move was forgotten, otherwise counts down (Gen 1 counts
    // down in MovePhase instead).
    const disabled = b.getTag(VOLATILE.DISABLED);
    if (alive() && disabled && gen > 1) {
      if (!b.moves.some(m => m.id === disabled.moveId)) {
        ctx.removeTag(v, VOLATILE.DISABLED, { silent: true });
      } else if (--disabled.turns <= 0) {
        ctx.removeTag(v, VOLATILE.DISABLED, { silent: true });
        ctx.message('disabledNoMore', { pokemon: v });
      }
    }

    // Encore: ends silently if the slot changed; counts down, or ends early at 0 PP.
    const encore = b.getTag(VOLATILE.ENCORE);
    if (alive() && encore) {
      const slot = b.moves[encore.moveIndex];
      if (slot?.id !== encore.moveId) {
        ctx.removeTag(v, VOLATILE.ENCORE, { silent: true });
      } else if (--encore.turns <= 0 || slot.pp === 0) {
        ctx.removeTag(v, VOLATILE.ENCORE, { silent: true });
        ctx.message('encoreEnded', { pokemon: v });
      }
    }

    for (const tag of COUNTDOWN_TAGS) {
      const t = b.getTag(tag);
      if (!alive() || !t || t.turns == null) continue;
      t.turns -= 1;
      if (t.turns <= 0) ctx.removeTag(v, tag, { silent: true });
    }

    for (const tag of TIMED_TAGS) {
      const t = b.getTag(tag);
      if (alive() && t?.turns != null && --t.turns <= 0) ctx.removeTag(v, tag);
    }

    // Taunt counts down silently.
    const taunt = b.getTag(VOLATILE.TAUNT);
    if (alive() && taunt && --taunt.turns <= 0) ctx.removeTag(v, VOLATILE.TAUNT, { silent: true });

    // Yawn: the target falls asleep at the end of the next turn (2–5 turns of sleep).
    const yawn = b.getTag(VOLATILE.YAWN);
    if (alive() && yawn) {
      yawn.turns -= 1;
      if (yawn.turns <= 0) {
        ctx.removeTag(v, VOLATILE.YAWN, { silent: true });
        if (!b.status) ctx.trySetStatus(v, STATUS.SLEEP, { turns: battle.rng.int(4, 'sleepTurns') + 2, ignoreImmunity: true });
      }
    }

    // pokeemerald ENDTURN_ITEMS2 (moveTurn TRUE): status berries for a status set this turn (Yawn).
    if (gen >= 3 && alive()) endTurnItem(battle, b, true);

    if (alive() && b.status === STATUS.FROZEN && !hasFrostbite(battle, b) && Mechanics.thawTiming(gen) === 'endOfTurn'
      && Mechanics.rollThaw(battle.rng.port('thaw'), gen)) {
      ctx.cureStatus(v);
    }
  }

  // ─── Perish Song ──────────────────────────────────────────────────────────

  /** "PERISH count fell to N" each turn, starting at 3; the battler faints at 0. */
  perishSong(battle, b) {
    const tag = b.getTag(VOLATILE.PERISH_SONG);
    if (!tag || b.isFainted() || !b.isActive()) return;
    const v = viewOf(b);
    battle.ctx.message('perishCount', { pokemon: v, count: tag.count });
    if (tag.count <= 0) {
      battle.ctx.removeTag(v, VOLATILE.PERISH_SONG, { silent: true });
      battle.ctx.damage(v, b.hp, { cause: 'perishSong' });
    } else {
      tag.count -= 1;
    }
  }
}

/** Gen 2 order: the player's battlers, then the enemy's (pokecrystal SetPlayerTurn / SetEnemyTurn). */
function playerFirst(battle) {
  return battle.field.activeBattlers().filter(b => !b.isFainted())
    .sort(byPlayerFirst);
}

/** Active battlers, fastest first (slowest first in Trick Room; ties in field order). */
function byspeed(battle) {
  const field = { weather: battle.ctx.weather };
  const way = battle.field.conditions[FIELD_CONDITION.TRICK_ROOM] ? -1 : 1;
  return battle.field.activeBattlers()
    .map(b => ({ b, s: b.effectiveSpeed(field) }))
    .sort((x, y) => way * (y.s - x.s) || byFieldOrder(x.b, y.b))
    .map(x => x.b);
}
