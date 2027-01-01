import { getBattleItemEffect, battleItemOutcome, battleItemFails, bagItemName, VOLATILE, SIDE_CONDITION, STATUS } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import { MESSAGES, statName } from '../text/messages.js';

/**
 * Bag items used by the player (`{type:'item'}` commands). data's battleEffects.js says what an
 * item does in each generation; this module reads the battle state for it and applies it.
 *
 * The decomps apply an item when it is chosen (Gen 3 bag / party menu) or at the start of the
 * turn (Gen 1/2); this engine applies every item as the first action of the turn, and prints the
 * party-menu text then (see docs/PortingReference.md).
 */

// ─── Lookup ─────────────────────────────────────────────────────────────────

/** The item's effect in the battle's generation, or null when it has no battle use. */
export function bagEffect(battle, item) {
  return getBattleItemEffect(item, battle.generation);
}

/**
 * What data's battleItemOutcome needs to know about a party member.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 */
export function itemTargetState(battle, b) {
  const active = b.isActive();
  return {
    hp: b.hp,
    maxHp: b.maxHp,
    status: b.status,
    active,
    confused: active && b.hasTag(VOLATILE.CONFUSED),
    infatuated: active && b.hasTag(VOLATILE.INFATUATED),
    moves: b.moves.map(m => ({ pp: m.pp, maxPp: m.maxPp })),
    stages: b.stages,
    focusEnergy: b.hasTag(VOLATILE.FOCUS_ENERGY),
    mist: battle.generation === 1 ? b.hasTag(VOLATILE.MIST_GEN1) : !!b.side.conditions[SIDE_CONDITION.MIST],
    xAccuracy: b.hasTag(VOLATILE.X_ACCURACY),
  };
}

/** The outcome of using an item on a party member: `{hp, cure, pp, stat}`. */
export function itemOutcome(battle, effect, b, moveIndex) {
  return battleItemOutcome(effect, itemTargetState(battle, b), { generation: battle.generation, moveIndex });
}

/** "It won't have any effect.": the item is kept and the command refused. */
export function itemWouldFail(battle, effect, b, moveIndex) {
  return battleItemFails(effect, itemTargetState(battle, b), { generation: battle.generation, moveIndex });
}

/** Message key for the generation: `bagHp` → `bagHpGen2` when that wording exists. */
export function genKey(base, gen) {
  const suffix = gen === 1 ? 'Gen1' : gen === 2 ? 'Gen2' : '';
  if (suffix && MESSAGES[base + suffix]) return base + suffix;
  if (gen === 1 && MESSAGES[`${base}Gen2`]) return `${base}Gen2`;
  return base;
}

// ─── Apply ──────────────────────────────────────────────────────────────────

/**
 * Use an item. The command was validated (it has an effect) when it was chosen.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user - The active battler whose turn it is
 * @param {{item:string, target?:number, moveIndex?:number}} command
 */
export function useBagItem(battle, user, command) {
  const gen = battle.generation;
  const effect = bagEffect(battle, command.item);
  const name = bagItemName(effect.id, gen);
  const side = user.side;
  const target = effect.use === 'medicine' || effect.use === 'pp' ? side.party[command.target] : user;
  battle.takeBagItem(effect.id, user.owner);
  battle.emit('item:use', {
    item: effect.id, battlerIndex: user.battlerIndex, side: side.index, partyIndex: target.partyIndex,
    ...(effect.use === 'escape' && { escape: true }),
  });
  const usedText = () => battle.message(gen === 1 ? 'playerUsedItemGen1' : 'playerUsedItem', { player: battle.playerName, item: name });

  if (effect.use === 'escape') {
    usedText();
    battle.emit('run:success', { battlerIndex: user.battlerIndex, item: effect.id });
    battle.end('run');
    return;
  }
  if (effect.use === 'stat') {
    if (gen <= 2) usedText();
    applyStatItem(battle, effect, target);
    return;
  }
  const o = itemOutcome(battle, effect, target, command.moveIndex);
  const pokemon = target.name;
  const say = (base, params = {}) => battle.message(genKey(base, gen), { pokemon, ...params });
  if (effect.use === 'pp') {
    for (const i of o.pp) restorePp(battle, target, i, effect.pp);
    say('ppRestored');
    return;
  }

  // Medicine
  const revived = effect.revive && o.hp > 0;
  if (o.hp > 0) heal(battle, target, o.hp, revived);
  for (const kind of o.cure) cure(battle, target, kind);
  if (revived && gen <= 2) say('bagRevived');
  else if (o.hp > 0) say('bagHp', { amount: o.hp });
  else if (o.cure.length === 1 && effect.cureLabel !== 'all') say(`bagCured${o.cure[0]}`);
  else if (o.cure.length) say('bagHealthy');
}

// ─── Trainer items ──────────────────────────────────────────────────────────

/** What a trainer's item use can cure, in pokeemerald's AI_HEAL_* order. */
export const TRAINER_CURE_KINDS = Object.freeze(['CONFUSION', 'PARALYSIS', 'FREEZE', 'BURN', 'POISON', 'SLEEP']);

/** pokeemerald gTrainerItemCuredStatusStringIds, by the kind cured. */
const TRAINER_CURE_KEY = {
  CONFUSION: 'trainerItemSnappedOut', PARALYSIS: 'trainerItemCuredParalysis', FREEZE: 'trainerItemDefrosted',
  BURN: 'trainerItemHealedBurn', POISON: 'trainerItemCuredPoison', SLEEP: 'trainerItemWokeIt',
};

/**
 * An AI trainer uses one of its items on its active Pokémon (ai/trainerItems.js; command `trainerItem: true`).
 * Nothing is taken from a bag: the item left the trainer's items when the AI chose it. Same events as the
 * player's items; the text is the decomp's:
 * - Gen 3 (pokeemerald BattleScript_OpponentUses*): "{trainer} used {item}!", then the item's own line: HP restored,
 *   the status cured, "Using {item}, the {stat} of {pokemon} rose!" (also at +6), Dire Hit's "to get pumped",
 *   Guard Spec's Mist.
 * - Gen 1/2 (pokered AIBattleUseItemText, pokecrystal EnemyUsedOnText): "{trainer} used {item} on {pokemon}!";
 *   only stat items print more (as the player's do).
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {{item:string}} command
 */
export function useTrainerItem(battle, user, command) {
  const gen = battle.generation;
  const effect = bagEffect(battle, command.item);
  const item = bagItemName(effect.id, gen);
  const trainer = user.side.name ?? 'TRAINER';
  battle.emit('item:use', {
    item: effect.id, battlerIndex: user.battlerIndex, side: user.side.index, partyIndex: user.partyIndex,
  });
  if (gen <= 2) {
    battle.message('trainerUsedItemOn', { trainer, item, pokemon: user.name });
    if (effect.use === 'stat') {
      applyStatItem(battle, effect, user);
      return;
    }
    const o = itemOutcome(battle, effect, user);
    if (o.hp > 0) heal(battle, user, o.hp, false);
    for (const kind of o.cure) cure(battle, user, kind);
    return;
  }

  battle.message('trainerUsedItem', { trainer, item });
  const pokemon = battle.nameOf(user);
  if (effect.use === 'stat') {
    const v = viewOf(user);
    if (effect.mist) {
      battle.ctx.addSideCondition(user.side.index, SIDE_CONDITION.MIST, { turns: 5 }, { source: v });
      return;
    }
    if (effect.focusEnergy) {
      battle.ctx.addTag(v, VOLATILE.FOCUS_ENERGY, {}, { silent: true });
      battle.message('trainerItemPumped', { pokemon, item });
      return;
    }
    const stats = Object.keys(effect.stages ?? {});
    battle.ctx.changeStatStages(v, effect.stages, { self: true, source: v, silent: true });
    battle.message('trainerItemStatRose', { pokemon, item, stat: statName(stats[0], gen) });
    return;
  }
  const o = itemOutcome(battle, effect, user);
  if (o.hp > 0) heal(battle, user, o.hp, false);
  for (const kind of o.cure) cure(battle, user, kind);
  if (effect.hp != null) {
    battle.message('trainerItemRestoredHealth', { pokemon, item });
    return;
  }
  // pokeemerald HandleAction_UseItem: confusion with another status prints the sleep line.
  const cured = TRAINER_CURE_KINDS.filter(k => o.cure.includes(k));
  const kind = cured.includes('CONFUSION') && cured.length > 1 ? 'SLEEP' : cured[0];
  if (kind) battle.message(TRAINER_CURE_KEY[kind], { pokemon, item });
}

const eventTarget = b => ({ battlerIndex: b.battlerIndex, side: b.side.index, partyIndex: b.partyIndex });

function heal(battle, b, amount, revive) {
  if (revive) {
    b.hp = amount;
    b.status = null;
    b.statusTurns = 0;
  } else {
    b.hp += amount;
  }
  battle.emit('heal', { ...eventTarget(b), amount, hp: b.hp, maxHp: b.maxHp, cause: revive ? 'revive' : 'item', source: null });
}

function cure(battle, b, kind) {
  if (kind === 'CONFUSION' || kind === 'INFATUATION') {
    battle.ctx.removeTag(viewOf(b), kind === 'CONFUSION' ? VOLATILE.CONFUSED : VOLATILE.INFATUATED, { silent: true });
    return;
  }
  const was = b.status;
  b.status = null;
  b.statusTurns = 0;
  b.summon.toxicCounter = 0;
  // A Pokémon woken by an item stops having Nightmares (pokeemerald, pokecrystal HealStatus).
  if (was === STATUS.SLEEP && b.isActive()) battle.ctx.removeTag(viewOf(b), VOLATILE.NIGHTMARE, { silent: true });
  battle.emit('status:cure', { ...eventTarget(b), status: was });
}

function restorePp(battle, b, i, amount) {
  const m = b.moves[i];
  m.pp = amount === 'full' ? m.maxPp : Math.min(m.maxPp, m.pp + amount);
  battle.emit('move:pp-change', { ...eventTarget(b), moveIndex: i, pp: m.pp });
}

/**
 * X items, Dire Hit, Guard Spec, Gen 1/2 X Accuracy. Gen 1/2 X items at +6 are still used up:
 * Gen 1 prints "Nothing happened!" (pokered ItemUseXStat), Gen 2 the won't-rise text
 * (pokecrystal BattleCommand_StatUpFailText). Gen 1/2 Dire Hit, Guard Spec and X Accuracy only
 * set their flag after the "used" text.
 */
function applyStatItem(battle, effect, b) {
  const ctx = battle.ctx;
  const v = viewOf(b);
  const gen = battle.generation;
  if (effect.focusEnergy) ctx.addTag(v, VOLATILE.FOCUS_ENERGY, {}, { silent: gen <= 2 });
  if (effect.xAccuracy) ctx.addTag(v, VOLATILE.X_ACCURACY, {}, { silent: true });
  if (effect.mist) {
    if (gen === 1) ctx.addTag(v, VOLATILE.MIST_GEN1, {}, { silent: true });
    else ctx.addSideCondition(b.side.index, SIDE_CONDITION.MIST, { turns: 5 }, { source: v, silent: gen === 2 });
  }
  const stages = effect.stages ?? {};
  if (!Object.keys(stages).length) return;
  if (gen === 1 && Object.keys(stages).every(s => (b.stages[s] ?? 0) >= 6)) battle.message('nothingHappened');
  else ctx.changeStatStages(v, stages, { self: true, source: v });
}
