import BattleHarness, { mon } from '../testing/BattleHarness.js';

const roam = ({ player, enemy, ...config } = {}) => new BattleHarness({
  player: [player ?? mon('slowpoke', 50, ['tackle', 'quick attack'])],
  enemy: [enemy ?? mon('raikou', 50, ['spark'])],
  playerSide: { bag: { poke_ball: 5 } }, roamer: true, ...config,
});
const texts = events => events.filter(e => e.type === 'message').map(e => e.text);
const fight = (h, moveIndex = 0) => h.submit({ type: 'fight', moveIndex });

describe('a roaming Pokémon', () => {
  test('flees on its turn, before a slower Pokémon moves', () => {
    const h = roam().start();
    fight(h);
    expect(h.request.result.outcome).toBe('fled');
    expect(texts(h.last)).toContain('Wild RAIKOU fled!');
    expect(h.last.map(e => e.type)).not.toContain('move:use');
    expect(h.request.result.roamer).toEqual({ hp: h.battle.field.enemy.party[0].maxHp, status: null });
  });

  test('a priority move lands first, and the result keeps the damage', () => {
    const h = roam().start();
    fight(h, 1);
    const { maxHp } = h.battle.field.enemy.party[0];
    expect(h.request.result.outcome).toBe('fled');
    expect(h.request.result.roamer.hp).toBeLessThan(maxHp);
  });

  test('keeps the status it left with', () => {
    const h = roam({ enemy: mon('raikou', 50, ['spark'], { hp: 40, status: 'BURN' }) }).start();
    fight(h);
    expect(h.request.result.roamer).toEqual({ hp: 40, status: 'BURN' });
  });

  test('with player.trainers the result has it too', () => {
    const h = new BattleHarness({
      playerSide: { trainers: [{ id: 'me', name: 'ME', controller: 'human', party: [mon('slowpoke', 50, ['tackle'])] }] },
      enemy: [mon('raikou', 50, ['spark'], { hp: 40 })], roamer: true,
    }).start();
    fight(h);
    expect(h.request.result.trainers).toHaveLength(1);
    expect(h.request.result.roamer).toEqual({ hp: 40, status: null });
  });

  test.each([
    ['Shadow Tag', mon('wobbuffet', 50, ['tackle'], { ability: 'SHADOW_TAG' })],
    ['Arena Trap', mon('diglett', 50, ['tackle'], { ability: 'ARENA_TRAP' })],
  ])('%s holds it: it fights', (_, player) => {
    const h = roam({ player }).start();
    fight(h);
    expect(h.last.filter(e => e.type === 'move:use').map(e => e.battlerIndex)).toContain(1);
    expect(texts(h.last)).not.toContain('Wild RAIKOU fled!');
  });

  test('Mean Look from a faster Pokémon stops it, then holds it', () => {
    const h = roam({ player: mon('crobat', 80, ['mean look', 'tackle']) }).start();
    fight(h);
    expect(texts(h.last)).toContain("Can't escape!");
    expect(h.battle.ended).toBe(false);
    fight(h, 1);
    expect(texts(h.last)).not.toContain("Can't escape!");
    expect(h.last.some(e => e.type === 'move:use' && e.battlerIndex === 1)).toBe(true);
  });

  test('only a wild single can have one', () => {
    expect(() => roam({ type: 'trainer' }).start()).toThrow('roamer is for wild single battles');
  });

  test('an ordinary battle has no roamer in its result', () => {
    const h = roam({ roamer: false }).start();
    h.submit({ type: 'run' });
    for (let i = 0; i < 20 && !h.battle.ended; i++) h.submit({ type: 'run' });
    if (h.battle.ended) expect(h.request.result).not.toHaveProperty('roamer');
  });
});
