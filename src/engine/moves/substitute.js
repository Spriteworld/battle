import { VOLATILE } from '@spriteworld/pokemon-data';
import { viewOf } from '../field/BattlerView.js';

/**
 * Damage a Substitute instead of its owner (pokeemerald Cmd_datahpupdate): it takes at most
 * its own HP, and nothing passes through. "The SUBSTITUTE took damage", then "faded" if it broke.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} target
 * @param {{hp:number}} sub - the SUBSTITUTE tag state
 * @param {number} dmg
 * @returns {number} the HP the Substitute lost (drain and recoil use this)
 */
export function hitSubstitute(battle, target, sub, dmg) {
  const ctx = battle.ctx;
  const tv = viewOf(target);
  const amount = Math.min(dmg, sub.hp);
  const hp = sub.hp - amount;
  ctx.updateTag(tv, VOLATILE.SUBSTITUTE, { ...sub, hp });
  battle.emit('substitute:damage', { battlerIndex: target.battlerIndex, amount, hp });
  ctx.message('substituteDamaged', { pokemon: tv });
  if (hp <= 0) {
    ctx.removeTag(tv, VOLATILE.SUBSTITUTE, { silent: true });
    ctx.message('substituteFaded', { pokemon: tv });
  }
  return amount;
}
