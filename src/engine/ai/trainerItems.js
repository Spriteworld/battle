import { getBattleItemEffect, VOLATILE, SIDE_CONDITION } from '@spriteworld/data';
import { itemOutcome, TRAINER_CURE_KINDS } from '../items/bagItems.js';

/**
 * Trainer item use (docs/AI.md), pokeemerald ShouldUseItem (battle_ai_switch_items.c):
 * - An enemy trainer carries up to 4 items (`enemy.items`). Each is used once, by whichever of its Pokémon needs it.
 * - An AI with the `items` flag checks them in order after switching and before picking a move.
 * - Only the first item is always considered. Item *i* (0-based) is checked only while the trainer has at most
 *   `itemsNo − i + 1` Pokémon left, so later items are kept for the end of the battle.
 * - The item is taken out when it is chosen, so two Pokémon never choose the same one.
 * The rules by item kind are in shouldUse. These rules play every generation; pokered and pokecrystal decide
 * trainer items by trainer class instead, which is not reproduced.
 */

/** pokeemerald MAX_TRAINER_ITEMS. */
export const MAX_TRAINER_ITEMS = 4;

/** pokeemerald's heal parameters for HP items without a fixed amount (ITEM6_HEAL_HP_FULL / _HALF). */
const HEAL_PARAM = { full: 255, half: 254 };

/**
 * The pokeemerald AI item type of a battle item effect (GetAI_ItemType), or null when a trainer can't use it
 * (Poké Balls, escape items, PP items, revives, items with no battle use).
 * @param {object|null} effect - data getBattleItemEffect
 * @returns {'fullRestore'|'healHp'|'cureCondition'|'xStat'|'guardSpec'|null}
 */
export function aiItemType(effect) {
  if (!effect) return null;
  if (effect.id === 'full_restore') return 'fullRestore';
  if (effect.use === 'medicine' && !effect.revive) {
    if (effect.hp != null) return 'healHp';
    if ((effect.cure ?? []).some(k => TRAINER_CURE_KINDS.includes(k))) return 'cureCondition';
    return null;
  }
  if (effect.use === 'stat') return effect.mist ? 'guardSpec' : 'xStat';
  return null;
}

/**
 * Check a trainer's `enemy.items` list and give it back as item ids.
 * @param {unknown} items
 * @param {number} generation
 * @returns {string[]}
 * @throws {Error} with the reason when the list is invalid
 */
export function normalizeTrainerItems(items, generation) {
  if (items === undefined) return [];
  if (!Array.isArray(items)) throw new Error('enemy.items must be a list of item ids');
  if (items.length > MAX_TRAINER_ITEMS) throw new Error(`enemy.items holds at most ${MAX_TRAINER_ITEMS} items (got ${items.length})`);
  return items.map(item => {
    const effect = typeof item === 'string' ? getBattleItemEffect(item, generation) : null;
    if (!aiItemType(effect)) throw new Error(`enemy.items: a trainer can't use ${JSON.stringify(item)} in Gen ${generation}`);
    return effect.id;
  });
}

/** Whether the Pokémon is on its first turn out (pokeemerald isFirstTurn ≠ 0 when commands are chosen). */
const firstTurn = b => b.summon.firstTurn > 0;

/**
 * Whether the AI uses this item on `b` now (pokeemerald ShouldUseItem's switch):
 * - Full Restore: HP below 1/4.
 * - HP items: HP below 1/4, or more HP missing than the item heals (Max Potion counts as 255).
 * - Cure items: it has a status or confusion the item cures.
 * - X items, Dire Hit: on its first turn out only (even at +6).
 * - Guard Spec: on its first turn out, with no Mist on its side.
 */
function shouldUse(battle, b, effect) {
  const type = aiItemType(effect);
  const low = b.hp < Math.floor(b.maxHp / 4);
  switch (type) {
    case 'fullRestore':
      return low;
    case 'healHp': {
      const heal = effect.hp === 'quarter' ? Math.floor(b.maxHp / 4) : HEAL_PARAM[effect.hp] ?? effect.hp;
      return low || b.maxHp - b.hp > heal;
    }
    case 'cureCondition':
      return itemOutcome(battle, effect, b).cure.some(k => TRAINER_CURE_KINDS.includes(k));
    case 'xStat':
      return firstTurn(b);
    case 'guardSpec':
      return firstTurn(b) && !mistUp(battle, b);
    default:
      return false;
  }
}

function mistUp(battle, b) {
  return battle.generation === 1 ? b.hasTag(VOLATILE.MIST_GEN1) : !!b.side.conditions[SIDE_CONDITION.MIST];
}

/**
 * An item command when the battler's AI uses one of its trainer's items now, or null. The item is taken out
 * of the trainer's items.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @param {import('./presets.js').AiSpec} ai
 * @param {number} slot
 * @returns {{type:'item', slot:number, item:string, target:number, trainerItem:true}|null}
 */
export function trainerItemCommand(battle, b, ai, slot) {
  const side = b.side;
  const items = side.aiItems;
  if (!ai.flags.has('items') || b.wild || !items?.length || b.isFainted()) return null;
  const validMons = side.party.filter(p => p.hp > 0 && !p.wild).length;
  for (let i = 0; i < items.length; i++) {
    if (i !== 0 && validMons > side.aiItemsNo - i + 1) continue;
    if (!items[i]) continue;
    const effect = getBattleItemEffect(items[i], battle.generation);
    if (!shouldUse(battle, b, effect)) continue;
    items[i] = null;
    return { type: 'item', slot, item: effect.id, target: b.partyIndex, trainerItem: true };
  }
  return null;
}
