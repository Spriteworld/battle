import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

const duel = () => new BattleHarness({
  generation: 3,
  type: 'trainer',
  player: [mon('pikachu', 50, ['splash']), mon('mew', 50, ['splash'])],
  enemy: [mon('kangaskhan', 50, ['splash'])],
  seed: 1,
}).start();

describe('BattleContext.terastallize', () => {
  test('sets the Tera type and types, emits tera:activate and the message', () => {
    const h = duel();
    h.battle.ctx.terastallize(viewOf(h.player()), 'WATER');
    expect(h.player().teraType).toBe('WATER');
    expect(h.player().types).toEqual(['WATER']);
    expect(h.events('tera:activate')).toEqual([expect.objectContaining({ battlerIndex: 0, teraType: 'WATER', types: ['WATER'] })]);
    expect(h.messages()).toContain('PIKACHU has Terastallized into the WATER type!');
    expect(h.player().view().teraType).toBe('WATER');
  });

  test('Stellar keeps the species\' types', () => {
    const h = duel();
    h.battle.ctx.terastallize(viewOf(h.player()), 'STELLAR');
    expect(h.player().types).toEqual(['ELECTRIC']);
    expect(h.events('tera:activate')[0].types).toEqual(['ELECTRIC']);
  });

  test('the Tera type lasts through switching out and back in', () => {
    const h = duel();
    const pikachu = h.player();
    h.battle.ctx.terastallize(viewOf(pikachu), 'WATER');
    h.switchTo(1);
    h.switchTo(0);
    expect(h.player()).toBe(pikachu);
    expect(pikachu.types).toEqual(['WATER']);
    expect(h.events('switch:in').at(-1).teraType).toBe('WATER');
  });
});
