import { applyHeldItem, heldItemRunsOn, Abilities } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import { byFieldOrder } from '../field/BattleField.js';

/**
 * Held-item dispatch: the engine side of data's HeldItemAttr v2 (see data/docs/BattleRules.md
 * "Held items"). Each helper runs one hook at the point where the decomp's battle flow does, with
 * `battle.ctx` as the ctx port. Nothing here decides an item's effect; the attrs do.
 *
 * Gen 3 (pokeemerald ItemBattleEffects):
 * - ITEMEFFECT_ON_SWITCH_IN → `switchIn` (battle start in turn order, then each switch-in)
 * - ITEMEFFECT_NORMAL at ENDTURN_ITEMS1 → `leftovers`, `ppRestore`, `endTurn` (moveTurn false);
 *   at ENDTURN_ITEMS2 and after every action (battler 0 only) → `endTurn` (moveTurn true)
 * - ITEMEFFECT_MOVE_END → `moveEnd` for every battler
 * - ITEMEFFECT_KINGSROCK_SHELLBELL → `afterDamage` for the attacker
 * Gen 2 (pokecrystal HandleBetweenTurnEffects): Leftovers, then Mysteryberry, then the healing
 * items for each side; Berserk Gene (`switchIn`) before each turn's commands; status and
 * confusion berries also right after a move (`moveEnd`).
 */

// ─── Core ───────────────────────────────────────────────────────────────────

/**
 * Run one hook for a battler's held item.
 * @param {import('../Battle.js').default} battle
 * @param {import('@spriteworld/data').HeldItemHook} hook
 * @param {import('../field/Battler.js').default} battler
 * @param {object} [params]
 * @returns {object} the params, with `applied`
 */
export function runHeldItem(battle, hook, battler, params = {}) {
  const p = Object.assign(params, { ctx: battle.ctx, holder: viewOf(battler) });
  p.applied = itemWorks(battle, battler) && applyHeldItem(hook, p, battler.item);
  return p;
}

/**
 * Whether a battler's held item can act: not under Klutz (Gen 4 ability), Embargo or Magic Room, and not a Berry while a foe
 * with Unnerve (Gen 5) is on the field.
 */
export function itemWorks(battle, battler) {
  if (!battler?.item || battler.itemSuppressed) return false; // Klutz, Embargo, Magic Room
  if (!battle.features.abilities) return true;
  return !(Abilities.isBerry(battler.item)
    && battle.field.opponentsOf(battler).some(o => o.isActive() && !o.isFainted() && o.hasAbility('UNNERVE')));
}

/** Whether a battler's held item has an attr on `hook`. */
export function itemHasHook(battle, battler, hook) {
  return itemWorks(battle, battler) && heldItemRunsOn(battler.item, hook, battle.generation);
}

/** Active battlers with HP, in field order. */
function onField(battle) {
  return battle.field.activeBattlers().filter(b => !b.isFainted()).sort(byFieldOrder);
}

const runIfHooked = (battle, hook, b, params) => (itemHasHook(battle, b, hook) ? runHeldItem(battle, hook, b, params) : null);

// ─── Switching ──────────────────────────────────────────────────────────────

/** A battler's switch-in item (White Herb, Amulet Coin). Gen 3; Gen 2's Berserk Gene is `turnStartItems`. */
export function switchInItem(battle, battler, { battleStart = false } = {}) {
  if (battle.generation < 3 || battler.isFainted()) return;
  runIfHooked(battle, 'switchIn', battler, { battleStart });
}

/** Battle start (pokeemerald TryDoEventsBeforeFirstTurn): every lead's switch-in item in speed order. */
export function battleStartItems(battle) {
  if (battle.generation < 3) return;
  const field = { weather: battle.ctx.weather };
  const leads = onField(battle)
    .map(b => ({ b, speed: b.effectiveSpeed(field) }))
    .sort((x, y) => y.speed - x.speed || byFieldOrder(x.b, y.b));
  for (const { b } of leads) switchInItem(battle, b, { battleStart: true });
}

/**
 * Gen 2, before each turn's commands (pokecrystal HandleBerserkGene): player, then enemy.
 * Amulet Coin counts for the player's lead too (pokecrystal checks it when the battle is won;
 * holding it on the field is the same thing).
 */
export function turnStartItems(battle) {
  if (battle.generation > 2) return; // Gen 1 with the heldItems battle feature times items like Gen 2
  for (const b of onField(battle)) runIfHooked(battle, 'switchIn', b);
}

// ─── End of turn ────────────────────────────────────────────────────────────

/** Gen 3 ENDTURN_ITEMS1 (moveTurn false) or ENDTURN_ITEMS2 (moveTurn true) for one battler. */
export function endTurnItem(battle, battler, moveTurn) {
  if (battle.generation < 3 || battler.isFainted() || !battler.isActive()) return;
  if (!moveTurn) {
    runIfHooked(battle, 'leftovers', battler, { moveTurn });
    runIfHooked(battle, 'ppRestore', battler, { moveTurn });
  }
  runIfHooked(battle, 'endTurn', battler, { moveTurn });
}

/**
 * Gen 2 (pokecrystal HandleBetweenTurnEffects, after Perish Song): Leftovers for each, then
 * Mysteryberry for each, then HP / status / confusion berries for each. `order` is player first.
 */
export function gen2EndTurnItems(battle, order) {
  if (battle.generation > 2) return;
  const alive = b => !b.isFainted() && b.isActive();
  for (const hook of ['leftovers', 'ppRestore', 'endTurn']) {
    for (const b of order) if (alive(b)) runIfHooked(battle, hook, b, { moveTurn: false });
  }
}

/** pokeemerald HandleFaintedMonActions case 6: ITEMEFFECT_NORMAL for battler 0, moveTurn true. */
export function actionEndItems(battle) {
  if (battle.generation < 3) return;
  const b = battle.field.battler(0);
  if (b && b.isActive() && !b.isFainted()) runIfHooked(battle, 'endTurn', b, { moveTurn: true });
}

// ─── Moves ──────────────────────────────────────────────────────────────────

/** pokeemerald MOVEEND_ITEM_EFFECTS_ALL: status cures and White Herb for every battler. */
export function moveEndItems(battle) {
  for (const b of onField(battle)) runIfHooked(battle, 'moveEnd', b);
}

/**
 * pokeemerald MOVEEND_KINGSROCK_SHELLBELL: once per move, for the attacker's item, with the
 * damage the move dealt to `target` (its last target).
 */
export function afterDamageItem(battle, user, target, move, damage, behindSubstitute = false) {
  if (user.isFainted() || !target) return;
  runIfHooked(battle, 'afterDamage', user, { target: viewOf(target), move, damage, behindSubstitute });
}

/** After the holder used a move (Choice Band lock). */
export function afterMoveItem(battle, user, move) {
  if (user.isFainted()) return;
  runIfHooked(battle, 'afterMove', user, { move });
}

/**
 * Focus Band: whether a lethal hit leaves the target at 1 HP. Returns the text to print after
 * the hit (`{key, params}`), or null.
 */
export function focusBand(battle, target, damage) {
  if (damage < target.hp) return null;
  const p = runIfHooked(battle, 'preventFaint', target, { damage });
  return p?.applied ? p.hungOn : null;
}
