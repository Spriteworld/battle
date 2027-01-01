import { Abilities, Mechanics } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import { byFieldOrder } from '../field/BattleField.js';
import { WEATHER_TEXT } from '../text/messages.js';

const { applyAbAttrs, abilityRunsOn } = Abilities;

/**
 * Ability dispatch: the engine side of data's AbAttr v2 (see data/docs/BattleRules.md
 * "Abilities"). Each helper runs one hook at the point pokeemerald's battle flow does, with
 * `battle.ctx` as the ctx port. Nothing here decides an ability's effect; the attrs do.
 */

// ─── Core ───────────────────────────────────────────────────────────────────

/**
 * Run one hook for a battler's ability, then for its PokeRogue passive.
 * @param {import('../Battle.js').default} battle
 * @param {import('@spriteworld/data').AbilityHook} hook
 * @param {import('../field/Battler.js').default} battler
 * @param {object} [params] - Hook params; BattlerViews for `user` / `source`; `moldBreaker` skips
 *   the battler's ignorable abilities (data IGNORABLE_ABILITIES)
 * @returns {object} the params, with `applied` (any attr applied) and `blocked`
 */
export function runAbility(battle, hook, battler, params = {}) {
  const p = Object.assign(params, { ctx: battle.ctx, holder: viewOf(battler) });
  // `moldBreaker`: the effect comes from a Mold Breaker's move, which ignores the ignorable abilities.
  const runs = key => !!key && !(p.moldBreaker && Mechanics.IGNORABLE_ABILITIES.has(key));
  p.applied = false;
  if (battler.abilitySuppressed) return p; // Gastro Acid, Core Enforcer
  p.applied = runs(battler.ability) && applyAbAttrs(hook, p, battler.ability);
  // PokeRogue passive: the same hook runs for it after the ability, unless the ability already blocked.
  const passive = battler.passive;
  if (passive && passive !== battler.ability && runs(passive) && !p.blocked && applyAbAttrs(hook, p, passive)) p.applied = true;
  return p;
}

/** The battler's ability keys: the ability, then the passive when it has a different one. */
function abilityKeysOf(battler) {
  if (battler.abilitySuppressed) return [];
  return [battler.ability, battler.passive !== battler.ability ? battler.passive : null].filter(Boolean);
}

/** Whether a battler's ability or passive has an attr on `hook` (skips building params). */
export function hasHook(battle, battler, hook) {
  if (!battler || battler.abilitySuppressed) return false;
  return (!!battler.ability && abilityRunsOn(battler.ability, hook, battle.rules))
    || (!!battler.passive && abilityRunsOn(battler.passive, hook, battle.rules));
}

/** Active battlers with HP, in field order. */
function onField(battle) {
  return battle.field.activeBattlers().filter(b => !b.isFainted()).sort(byFieldOrder);
}

// ─── Switching ──────────────────────────────────────────────────────────────

/**
 * Switch-in effects of one battler (pokeemerald switchineffects, after Spikes): `switchIn`,
 * then marks Intimidate / Trace pending, then the form and cure checks.
 * @param {{battleStart?: boolean}} [opts]
 */
export function switchInAbility(battle, battler, { battleStart = false } = {}) {
  if (!battle.features.abilities || battler.isFainted()) return;
  runAbility(battle, 'switchIn', battler, { battleStart });
  battler.summon.abilityPending = abilityKeysOf(battler).filter(k => abilityRunsOn(k, 'pendingSwitchIn', battle.rules));
  formCheck(battle);
  cureCheck(battle);
}

/**
 * Battle start (pokeemerald TryDoEventsBeforeFirstTurn): every lead's switch-in effect in speed
 * order, then the pending Intimidate / Trace.
 */
export function battleStartAbilities(battle) {
  if (!battle.features.abilities) return;
  const field = { weather: battle.ctx.weather };
  const leads = onField(battle)
    .map(b => ({ b, speed: b.effectiveSpeed(field) }))
    .sort((x, y) => y.speed - x.speed || byFieldOrder(x.b, y.b));
  for (const { b } of leads) switchInAbility(battle, b, { battleStart: true });
  flushPendingAbilities(battle);
}

/** A battler leaving the field (Natural Cure); not for faints. */
export function switchOutAbility(battle, battler) {
  if (!battler) return;
  if (battle.features.abilities && !battler.isFainted()) runAbility(battle, 'switchOut', battler);
  tryClearPrimalWeather(battle, battler);
}

/**
 * A primal weather (Gen 6) ends once no battler on the field has its ability (pokeemerald-expansion
 * BS_TryToClearPrimalWeather, run after a switch-out and a faint): "The heavy rain has lifted!" … The one the map has
 * stays.
 * @param {object} [leaving] - a battler still placed but on its way out
 * @returns {boolean} whether the weather ended
 */
export function tryClearPrimalWeather(battle, leaving = null) {
  const field = battle.field;
  const weather = field.weather;
  const ability = Mechanics.PRIMAL_WEATHER_ABILITIES[weather];
  if (!ability || weather === field.mapWeather) return false;
  if (battle.features.abilities && onField(battle).some(b => b !== leaving && b.hasAbility(ability))) return false;
  field.weather = null;
  field.weatherTurns = null;
  battle.emit('weather:end', { weather });
  battle.message(WEATHER_TEXT[weather][2]);
  return true;
}

/**
 * After every action (pokeemerald HandleFaintedMonActions case 6): pending Intimidate for every
 * battler in battlerIndex order, then pending Trace, then Forecast. Trace stays pending while it
 * has no foe to copy. Neither does anything against an unidentified ghost (pokefirered AbilityBattleEffects).
 */
export function flushPendingAbilities(battle) {
  if (!battle.features.abilities) return;
  for (const pass of battle.ghostVeiled ? [] : [0, 1]) {
    for (const b of onField(battle)) {
      // Each pending key (the ability, the passive) runs on its own, so an Intimidate passive doesn't end a pending Trace.
      for (const key of [...b.summon.abilityPending]) {
        const p = { pass, ctx: battle.ctx, holder: viewOf(b) };
        if (applyAbAttrs('pendingSwitchIn', p, key)) b.summon.abilityPending = b.summon.abilityPending.filter(k => k !== key);
      }
    }
  }
  formCheck(battle);
}

// ─── Field checks ───────────────────────────────────────────────────────────

/** Forecast for every battler (after weather changes and switch-ins). */
export function formCheck(battle) {
  if (!battle.features.abilities) return;
  for (const b of onField(battle)) if (hasHook(battle, b, 'formCheck')) runAbility(battle, 'formCheck', b);
}

/** pokeemerald ABILITYEFFECT_IMMUNITY: a battler whose ability forbids its status is cured. */
export function cureCheck(battle) {
  if (!battle.features.abilities) return;
  for (const b of onField(battle)) if (hasHook(battle, b, 'cureCheck')) runAbility(battle, 'cureCheck', b);
}

/** Whether Cloud Nine / Air Lock is on the field (weather has no effect). */
export function weatherSuppressed(battle) {
  if (!battle.features.abilities) return false;
  return onField(battle).some(b => b.hasAbility('CLOUD_NINE') || b.hasAbility('AIR_LOCK'));
}
