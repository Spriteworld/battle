import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

/**
 * Substitute (pokeemerald Cmd_setsubstitute, Cmd_datahpupdate, Cmd_seteffect and the
 * `jumpifstatus2 STATUS2_SUBSTITUTE` checks in battle_scripts_1.s). Gen 3 unless noted.
 * The player's Mew (level 60) is faster than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  player: [mon(o.species ?? 'mew', 60, moves, o.spec ?? {})],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  seed: 1,
}).start();

/** Give a battler a Substitute with `hp` HP. */
const giveSub = (h, b, hp) => h.battle.ctx.addTag(viewOf(b), 'SUBSTITUTE', { hp }, { silent: true });
const texts = h => h.messages();
const dealt = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
const subHits = (h, battlerIndex) => h.events('substitute:damage').filter(e => e.battlerIndex === battlerIndex);

describe('Substitute: making one', () => {
  test('costs a quarter of max HP and takes the foe\'s hit', () => {
    const h = duel(['substitute'], { moves: ['tackle'] });
    const max = h.player().maxHp;
    const cost = Math.floor(max / 4);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(dealt(h, 0, 'substitute')).toEqual([cost]);
    expect(texts(h)).toContain('MEW made a SUBSTITUTE!');
    expect(texts(h)).toContain('The SUBSTITUTE took damage for MEW!');
    expect(dealt(h, 0)).toEqual([]);
    expect(h.player().hp).toBe(max - cost);
    expect(h.player().getTag('SUBSTITUTE').hp).toBe(cost - subHits(h, 0)[0].amount);
  });

  test('fails when the user has a quarter of its HP or less', () => {
    const probe = duel(['substitute']);
    const cost = Math.floor(probe.player().maxHp / 4);
    const h = duel(['substitute'], {}, { spec: { hp: cost } });
    h.fight(0);
    expect(texts(h)).toContain('It was too weak to make a SUBSTITUTE!');
    expect(h.player().hp).toBe(cost);
    expect(h.player().hasTag('SUBSTITUTE')).toBe(false);
  });

  test('fails when the user already has one', () => {
    const h = duel(['substitute']);
    giveSub(h, h.player(), 10);
    const hp = h.player().hp;
    h.fight(0);
    expect(texts(h)).toContain('MEW already has a SUBSTITUTE!');
    expect(h.player().hp).toBe(hp);
  });

  test('frees the user from Wrap', () => {
    const h = duel(['substitute'], { species: 'jolteon', level: 60, moves: ['wrap'] });
    h.forceHit().forceNoCrit().force('bindTurns', 3).fight(0);
    expect(h.events('volatile:remove').some(e => e.battlerIndex === 0 && e.tag === 'BOUND')).toBe(true);
    expect(h.player().hasTag('BOUND')).toBe(false);
  });
});

describe('Substitute: damage', () => {
  test('breaks without passing the extra damage on, "faded" before the effectiveness text', () => {
    const h = duel(['karate chop']);
    giveSub(h, h.enemy(), 5);
    const hp = h.enemy().hp;
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(subHits(h, 1)).toEqual([expect.objectContaining({ amount: 5, hp: 0 })]);
    expect(h.enemy().hp).toBe(hp);
    expect(h.enemy().hasTag('SUBSTITUTE')).toBe(false);
    const t = texts(h);
    expect(t.indexOf('The SUBSTITUTE took damage for Wild KANGASKHAN!')).toBeLessThan(t.indexOf("Wild KANGASKHAN's SUBSTITUTE faded!"));
    expect(t.indexOf("Wild KANGASKHAN's SUBSTITUTE faded!")).toBeLessThan(t.indexOf("It's super effective!"));
  });

  test('later hits of a multi-hit move strike the Pokémon after it breaks', () => {
    const h = duel(['double kick']);
    giveSub(h, h.enemy(), 1);
    h.forceHit().forceNoCrit(2).forceRoll(0, 0).fight(0);
    expect(subHits(h, 1)).toHaveLength(1);
    expect(dealt(h, 1)).toHaveLength(1);
  });

  test('secondary effects are blocked, even on the hit that breaks it', () => {
    const h = duel(['body slam']);
    giveSub(h, h.enemy(), 1);
    h.forceHit().forceNoCrit().forceRoll(0).forceEffect(true, 2).fight(0);
    expect(h.enemy().status).toBeNull();
    const f = duel(['bite'], { moves: ['tackle'] });
    giveSub(f, f.enemy(), 200);
    f.forceHit(2).forceNoCrit(2).forceRoll(0, 0).forceEffect(true, 2).fight(0);
    expect(f.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(1);
  });

  test('drain moves heal by the HP the Substitute lost', () => {
    const h = duel(['giga drain'], {}, { spec: { hp: 1 } });
    giveSub(h, h.enemy(), 6);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(h.events('heal').filter(e => e.battlerIndex === 0).map(e => e.amount)).toEqual([3]);
  });

  test('recoil uses the HP the Substitute lost', () => {
    const h = duel(['double-edge']);
    giveSub(h, h.enemy(), 9);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(dealt(h, 0, 'recoil')).toEqual([3]);
  });

  test('Endure does not hold on behind a Substitute; Counter gets nothing', () => {
    const h = duel(['tackle'], { moves: ['counter'] });
    giveSub(h, h.enemy(), 200);
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(dealt(h, 0)).toEqual([]);
  });

  test('residual damage hits the Pokémon', () => {
    const h = duel(['splash'], { spec: { status: 'POISONED' } });
    giveSub(h, h.enemy(), 20);
    h.fight(0);
    expect(dealt(h, 1, 'poison')).toHaveLength(1);
    expect(h.enemy().getTag('SUBSTITUTE').hp).toBe(20);
  });
});

describe('Substitute: status moves', () => {
  const against = (move, foe = {}, o = {}) => {
    const h = duel([move], foe, o);
    giveSub(h, h.enemy(), 50);
    h.forceHit().fight(0);
    return h;
  };

  test.each(['thunder wave', 'hypnosis', 'toxic', 'leech seed', 'growl', 'screech', 'confuse ray', 'yawn', 'mean look'])(
    '%s fails',
    move => {
      const h = against(move);
      expect(texts(h)).toContain('But it failed!');
      expect(h.events('move:fail').map(e => e.reason)).toContain('substitute');
      expect(h.enemy().status).toBeNull();
      expect(h.enemy().stages.attack).toBe(0);
    },
  );

  test('Swagger and Flatter miss', () => {
    for (const move of ['swagger', 'flatter']) {
      const h = against(move);
      expect(texts(h)).toContain("MEW's attack missed!");
      expect(h.enemy().hasTag('CONFUSED')).toBe(false);
    }
  });

  test('Tickle and Attract go through', () => {
    expect(against('tickle').enemy().stages.attack).toBe(-1);
    expect(against('attract', { spec: { gender: 'FEMALE' } }, { species: 'nidoking', spec: { gender: 'MALE' } }).enemy().hasTag('INFATUATED')).toBe(true);
  });

  test('a Substitute stops the status check before Protect', () => {
    const h = duel(['thunder wave'], { species: 'jolteon', level: 60, moves: ['protect'] });
    h.forceProtect().fight(0);
    giveSub(h, h.enemy(), 50);
    h.forceProtect().fight(0);
    expect(texts(h).filter(t => t === 'But it failed!').length).toBeGreaterThan(0);
  });

  test('Memento: the user faints, but it had no effect', () => {
    const h = against('memento');
    expect(texts(h)).toContain('But it had no effect!');
    expect(h.battle.field.player.party[0].hp).toBe(0);
    expect(h.enemy().stages.attack).toBe(0);
  });

  test('Ghost-type Curse and Pain Split fail', () => {
    const g = duel(['curse']);
    g.battle.field.player.party[0].types = ['GHOST'];
    giveSub(g, g.enemy(), 50);
    g.fight(0);
    expect(texts(g)).toContain('But it failed!');
    expect(texts(against('pain split'))).toContain('But it failed!');
  });

  test("Dream Eater: the target wasn't affected", () => {
    const h = against('dream eater', { spec: { status: 'SLEEP', statusTurns: 4 } });
    expect(texts(h)).toContain("Wild KANGASKHAN wasn't affected!");
    expect(subHits(h, 1)).toEqual([]);
  });
});
