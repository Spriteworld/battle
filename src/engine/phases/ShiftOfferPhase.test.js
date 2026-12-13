import BattleError from '../core/BattleError.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/** Battle style SHIFT: a free switch offered before a trainer sends its next Pokémon. */
const battle = (o = {}) => new BattleHarness({
  type: o.type ?? 'trainer',
  format: o.format,
  options: { battleStyle: o.style ?? 'shift' },
  player: o.player ?? [mon('machamp', 50, ['karate_chop', 'splash']), mon('pikachu', 20, ['thunder_shock'])],
  enemy: o.enemy ?? [mon('rattata', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'])],
  enemySide: o.type === 'wild' ? {} : { name: 'JOEY' },
  seed: 1,
}).start();

const ko = h => h.forceHit().forceNoCrit().fight(0);

describe('ShiftOfferPhase', () => {
  test('names the next Pokémon and asks before the trainer sends it', () => {
    const h = ko(battle());
    expect(h.messages()).toContain('JOEY is about to use PIDGEY.');
    expect(h.request).toEqual({
      kind: 'switch', reason: 'shift', optional: true, player: 'PLAYER',
      incoming: { partyIndex: 1, name: 'PIDGEY' },
      slots: [{ slot: 0, options: [1] }],
    });
    // Not out yet.
    expect(h.messages()).not.toContain('JOEY sent out PIDGEY!');
  });

  test('declining keeps the Pokémon in, then the trainer sends its next one', () => {
    const h = ko(battle()).submit({ switches: [] });
    expect(h.messages()).toContain('JOEY sent out PIDGEY!');
    expect(h.messages()).not.toContain('MACHAMP, come back!');
    expect(h.request.kind).toBe('commands');
    expect(h.battle.field.player.active(0).name).toBe('MACHAMP');
  });

  test('{ partyIndex: null } declines too', () => {
    const h = ko(battle()).submit({ partyIndex: null });
    expect(h.battle.field.player.active(0).name).toBe('MACHAMP');
    expect(h.request.kind).toBe('commands');
  });

  test('switching withdraws the Pokémon and sends the pick before the trainer\'s', () => {
    const h = ko(battle()).submit({ switches: [{ slot: 0, partyIndex: 1 }] });
    const msgs = h.messages();
    const order = ['MACHAMP, come back!', 'Go! PIKACHU!', 'JOEY sent out PIDGEY!'].map(t => msgs.indexOf(t));
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(h.events('switch:out')).toEqual([expect.objectContaining({ side: 0, partyIndex: 0 })]);
    expect(h.battle.field.player.active(0).name).toBe('PIKACHU');
    expect(h.request.kind).toBe('commands');
  });

  test('an invalid pick is refused and the offer stands', () => {
    const h = ko(battle());
    expect(() => h.submit({ switches: [{ slot: 0, partyIndex: 0 }] })).toThrow(BattleError);
    expect(h.battle.request).toMatchObject({ kind: 'switch', reason: 'shift' });
  });

  test.each([
    ['battle style SET', { style: 'set' }],
    ['a lone Pokémon (nothing to switch to)', { player: [mon('machamp', 50, ['karate_chop'])] }],
  ])('no offer with %s', (_label, o) => {
    const h = ko(battle(o));
    expect(h.messages().some(t => t.includes('is about to use'))).toBe(false);
    expect(h.messages()).toContain('JOEY sent out PIDGEY!');
    expect(h.request.kind).toBe('commands');
  });

  test('no offer when the trainer has nothing left', () => {
    const h = ko(battle({ enemy: [mon('rattata', 5, ['splash'], { hp: 1 })] }));
    expect(h.request.kind).toBe('end');
  });

  test('SET is the default', () => {
    const h = new BattleHarness({
      type: 'trainer',
      player: [mon('machamp', 50, ['karate_chop']), mon('pikachu', 20, ['thunder_shock'])],
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'])],
      enemySide: { name: 'JOEY' },
    }).start();
    ko(h);
    expect(h.request.kind).toBe('commands');
  });

  test('an unknown battle style is refused', () => {
    expect(() => battle({ style: 'swap' })).toThrow('options.battleStyle must be shift or set');
  });

  test('autoFight declines the offer', () => {
    const h = battle().autoFight();
    expect(h.request.kind).toBe('end');
    expect(h.request.result.outcome).toBe('win');
  });
});
