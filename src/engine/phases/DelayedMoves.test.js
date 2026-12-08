import { applyDamageRandom } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

/**
 * Future Sight, Doom Desire and Wish: per-slot effects resolved at the end of a later turn
 * (pokeemerald Cmd_trysetfutureattack, Cmd_trywish, HandleWishPerishSongOnTurnEnd,
 * ENDTURN_WISH). Gen 3; the player's Mew (level 60) is faster than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: 3,
  type: o.type ?? 'wild',
  player: [mon('mew', 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  seed: 1,
}).start();

const texts = h => h.messages();
const dealt = (h, battlerIndex, cause) => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
const healed = h => h.events('heal').filter(e => e.cause === 'wish').map(e => e.amount);
const pending = (h, index, effect) => h.battle.field.slotEffects[index]?.[effect];

describe('Future Sight', () => {
  test('lands at the end of the third turn with the damage stored on use', () => {
    const h = duel(['future sight', 'splash']);
    h.fight(0);
    expect(texts(h)).toContain('MEW foresaw an attack!');
    expect(dealt(h, 1, 'move')).toEqual([]);
    const stored = pending(h, 1, 'FUTURE_SIGHT').damage;
    expect(stored).toBeGreaterThan(0);
    h.fight(1);
    expect(dealt(h, 1, 'futureSight')).toEqual([]);
    h.forceHit().forceRoll(7).fight(1);
    expect(texts(h)).toContain('Wild KANGASKHAN took the FUTURE SIGHT attack!');
    expect(dealt(h, 1, 'futureSight')).toEqual([applyDamageRandom(stored, 7, 3)]);
    expect(pending(h, 1, 'FUTURE_SIGHT')).toBeUndefined();
  });

  test('lands after residual damage', () => {
    const h = duel(['future sight', 'splash'], { spec: { status: 'POISONED' } });
    h.fight(0).fight(1).forceHit().forceRoll(0).fight(1);
    const t = texts(h);
    expect(t.lastIndexOf('Wild KANGASKHAN is hurt by poison!')).toBeLessThan(t.indexOf('Wild KANGASKHAN took the FUTURE SIGHT attack!'));
  });

  test('fails while one is pending on the target', () => {
    const h = duel(['future sight']);
    h.fight(0).fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('typeless: hits a Dark type, with no effectiveness text', () => {
    const h = duel(['future sight', 'splash'], { species: 'umbreon' });
    h.fight(0).fight(1).forceHit().forceRoll(0).fight(1);
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
    expect(texts(h).some(t => t.includes('effective') || t.includes("doesn't affect"))).toBe(false);
  });

  // battle_moves.h gives both moves flags = 0, so DEFENDER_IS_PROTECTED never holds.
  test('goes through Protect, on the turn it is used and the turn it lands', () => {
    const h = duel(['future sight', 'splash'], { species: 'jolteon', level: 60, moves: ['protect'] });
    h.forceProtect().fight(0);
    expect(texts(h)).toContain('MEW foresaw an attack!');
    h.forceProtect().fight(1);
    h.forceProtect().forceHit().forceRoll(0).fight(1);
    expect(texts(h)).toContain('Wild JOLTEON took the FUTURE SIGHT attack!');
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
  });

  test('can miss when it lands: "But it failed!"', () => {
    const h = duel(['future sight', 'splash']);
    h.fight(0).fight(1).forceMiss().fight(1);
    expect(texts(h).slice(-2)).toEqual(['Wild KANGASKHAN took the FUTURE SIGHT attack!', 'But it failed!']);
    expect(dealt(h, 1, 'futureSight')).toEqual([]);
  });

  test('hits a Substitute', () => {
    const h = duel(['future sight', 'splash']);
    h.fight(0).fight(1);
    h.battle.ctx.addTag(viewOf(h.enemy()), 'SUBSTITUTE', { hp: 300 }, { silent: true });
    h.forceHit().forceRoll(0).fight(1);
    expect(h.events('substitute:damage')).toHaveLength(1);
    expect(dealt(h, 1, 'futureSight')).toEqual([]);
  });

  test('lands even after its user switched out', () => {
    const h = duel(['future sight', 'splash'], {}, { type: 'trainer', bench: [mon('pikachu', 30, ['splash'])] });
    h.fight(0).switchTo(1).forceHit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('Foe KANGASKHAN took the FUTURE SIGHT attack!');
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
  });
});

describe('Doom Desire', () => {
  test('"chose DOOM DESIRE as its destiny", then lands like Future Sight', () => {
    const h = duel(['doom desire', 'splash']);
    h.fight(0);
    expect(texts(h)).toContain('MEW chose DOOM DESIRE as its destiny!');
    h.fight(1).forceHit().forceRoll(0).fight(1);
    expect(texts(h)).toContain('Wild KANGASKHAN took the DOOM DESIRE attack!');
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
  });
});

describe('Wish', () => {
  test('heals half max HP at the end of the next turn', () => {
    const h = duel(['wish', 'splash'], {}, { spec: { hp: 10 } });
    h.fight(0);
    expect(healed(h)).toEqual([]);
    h.fight(1);
    const half = Math.floor(h.player().maxHp / 2);
    expect(healed(h)).toEqual([half]);
    const t = texts(h);
    expect(t.indexOf("MEW's WISH came true!")).toBeLessThan(t.indexOf('MEW regained health!'));
    expect(h.player().hp).toBe(10 + half);
  });

  test('at full HP: "HP is full"', () => {
    const h = duel(['wish', 'splash']);
    h.fight(0).fight(1);
    expect(texts(h)).toContain("MEW's WISH came true!");
    expect(texts(h)).toContain("MEW's HP is full!");
    expect(healed(h)).toEqual([]);
  });

  test('fails while one is pending', () => {
    const h = duel(['wish'], {}, { spec: { hp: 10 } });
    h.fight(0).fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('heals whoever is in the slot, named after the wisher', () => {
    const h = duel(['wish', 'splash'], {}, { type: 'trainer', bench: [mon('pikachu', 30, ['splash'], { hp: 5 })] });
    h.fight(0).switchTo(1);
    expect(texts(h)).toContain("MEW's WISH came true!");
    expect(texts(h)).toContain('PIKACHU regained health!');
    expect(healed(h)).toHaveLength(1);
  });

  test('heals through a Substitute', () => {
    const h = duel(['wish', 'splash'], {}, { spec: { hp: 10 } });
    h.fight(0);
    h.battle.ctx.addTag(viewOf(h.player()), 'SUBSTITUTE', { hp: 5 }, { silent: true });
    h.fight(1);
    expect(healed(h)).toHaveLength(1);
  });
});
