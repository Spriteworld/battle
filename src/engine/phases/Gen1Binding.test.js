import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

/**
 * Gen 1 partial trapping (pokered TrappingEffect, MainInBattleLoop, SendOutMon / EnemySendOut,
 * AttackSubstitute): the binder still gets the battle menu, either side's send-out ends the
 * lock, and the repeats keep the full damage of a hit into a Substitute.
 */
const duel = (player, enemy, o = {}) => new BattleHarness({
  generation: 1,
  type: o.type ?? 'wild',
  player: [player, ...(o.bench ?? [])],
  enemy: [enemy, ...(o.foeBench ?? [])],
  enemySide: o.type === 'trainer' ? { name: 'BOB' } : {},
  seed: 1,
}).start();

const texts = h => h.messages();
const dealt = (h, battlerIndex) => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === 'move').map(e => e.amount);
const wrapper = (moves = ['wrap', 'splash']) => mon('arbok', 50, moves);
const foe = (moves = ['tackle']) => mon('rattata', 20, moves);

describe('Gen 1 partial trapping', () => {
  test('the binder is asked for a command; FIGHT continues the attack', () => {
    const h = duel(wrapper(), foe(), { bench: [mon('pidgey', 20, ['splash'])] });
    h.forceHit().force('bindTurns', 3).fight(0);
    const slot = h.request.slots[0];
    expect(slot.continuing).toEqual({ moveIndex: 0 });
    expect(slot.switchOptions).toEqual([1]);
    expect(slot.canRun).toBe(true);
    h.fight(1);
    expect(texts(h)).toContain("ARBOK's attack continues!");
    expect(texts(h)).not.toContain('ARBOK used SPLASH!');
  });

  test('the binder switching out frees the foe, which moves that turn', () => {
    const h = duel(wrapper(), foe(), { bench: [mon('pidgey', 20, ['splash'])] });
    h.forceHit().force('bindTurns', 3).fight(0);
    h.forceHit().switchTo(1);
    expect(h.player().name).toBe('PIDGEY');
    expect(texts(h)).toContain('Wild RATTATA used TACKLE!');
    expect(h.enemy().hasTag('BINDING')).toBe(false);
  });

  test('the target switching out ends the lock; the binder\'s FIGHT is a fresh Wrap', () => {
    const h = duel(mon('pidgey', 20, ['tackle']), mon('arbok', 50, ['wrap']), { bench: [mon('rattata', 20, ['splash'])] });
    h.forceHit().force('bindTurns', 3).fight(0);
    expect(h.enemy().hasTag('BINDING')).toBe(true);
    const pp = h.enemy().moves[0].pp;
    h.forceHit().force('bindTurns', 0).switchTo(1);
    expect(texts(h)).toContain('Wild ARBOK used WRAP!');
    expect(texts(h)).not.toContain("Wild ARBOK's attack continues!");
    expect(h.enemy().moves[0].pp).toBe(pp - 1);
    expect(h.enemy().getTag('BINDING').targetIndex).toBe(0);
  });

  test('an enemy binder whose target is switching out chooses its move freely', () => {
    const h = duel(mon('pidgey', 20, ['tackle']), mon('arbok', 50, ['wrap', 'leer']), { bench: [mon('rattata', 20, ['splash'])] });
    h.forceHit().force('bindTurns', 3).fight(0);
    h.switchTo(1);
    expect(texts(h)).not.toContain("Wild ARBOK's attack continues!");
    expect(h.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(2);
  });

  test('a failed escape keeps the foe held in place', () => {
    const h = duel(mon('slowpoke', 20, ['wrap']), mon('jolteon', 50, ['tackle']));
    h.forceHit(2).force('bindTurns', 3).fight(0);
    h.forceEscape(false).run();
    expect(h.battle.ended).toBe(false);
    expect(texts(h).filter(t => t === "Wild JOLTEON can't move!").length).toBe(1);
  });

  test('repeats into a Substitute keep the full damage, not what the Substitute absorbed', () => {
    const h = duel(wrapper(['wrap']), mon('snorlax', 60, ['splash']));
    h.battle.ctx.addTag(viewOf(h.enemy()), 'SUBSTITUTE', { hp: 1 }, { silent: true });
    h.forceHit().forceNoCrit().forceRoll(255).force('bindTurns', 3).fight(0);
    const tag = h.player().getTag('BINDING');
    expect(h.events('substitute:damage')[0].amount).toBe(1);
    expect(tag.damage).toBeGreaterThan(1);
    h.fight(0);
    expect(dealt(h, 1)).toEqual([tag.damage]);
  });
});
