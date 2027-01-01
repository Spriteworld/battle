import { getMoveDef } from '@spriteworld/data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Moves that copy from the target: Mimic, Sketch, Transform, Role Play, Skill Swap
 * (pokeemerald Cmd_mimicattackcopy, Cmd_copymovepermanently, Cmd_transformdataexecution,
 * Cmd_trycopyability, Cmd_tryswapabilities). Gen 3; the player's Pokémon (level 60) is faster
 * than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  player: [mon(o.species ?? 'mew', 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  seed: 1,
}).start();

const texts = h => h.messages();
const id = (name, gen = 3) => getMoveDef(name, gen).id;
const moveIds = b => b.moves.map(m => m.id);

describe('Mimic', () => {
  test('fails before the target has used a move, then copies its last move with 5 PP', () => {
    const h = duel(['mimic', 'tackle']);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
    h.fight(0);
    expect(texts(h)).toContain('MEW learned SPLASH!');
    expect(moveIds(h.player())).toEqual([id('splash'), id('tackle')]);
    expect(h.player().moves[0].pp).toBe(5);
    expect(h.events('move:slot')).toEqual([expect.objectContaining({ battlerIndex: 0, moveIndex: 0, moveId: id('splash'), pp: 5, permanent: false })]);
  });

  test('the copied move goes away on switch-out, and Mimic keeps the PP it spent', () => {
    const h = duel(['mimic'], {}, { bench: [mon('pikachu', 50, ['tackle'])] });
    h.fight(0).fight(0);
    const mew = h.battle.field.player.party[0];
    expect(moveIds(mew)).toEqual([id('splash')]);
    expect(mew.toSpec().moves).toEqual([expect.objectContaining({ id: id('mimic'), pp: mew.baseMoves[0].maxPp - 2 })]);
    h.switchTo(1);
    expect(moveIds(mew)).toEqual([id('mimic')]);
    expect(mew.moves[0].pp).toBe(mew.moves[0].maxPp - 2);
  });

  test("fails against the target's Substitute", () => {
    const h = duel(['mimic'], { moves: ['substitute'] });
    h.fight(0).fight(0);
    expect(h.events('move:slot')).toEqual([]);
    expect(h.events('move:fail').filter(e => e.battlerIndex === 0).at(-1)).toEqual(expect.objectContaining({ reason: 'substitute' }));
  });

  test('Gen 2: the copied move has 5 PP', () => {
    const h = duel(['mimic'], { moves: ['scratch'] }, { generation: 2 });
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    expect(moveIds(h.player())).toEqual([id('scratch', 2)]);
    expect(h.player().moves[0].pp).toBe(5);
  });
});

describe('Sketch', () => {
  test("copies the target's last move for good, with its full PP", () => {
    const h = duel(['sketch', 'splash'], { moves: ['spore'], level: 20 }, { species: 'smeargle', bench: [mon('pikachu', 50, ['tackle'])] });
    h.forceMiss().fight(1);
    h.forceMiss().fight(0);
    expect(texts(h)).toContain('SMEARGLE SKETCHED SPORE!');
    const smeargle = h.battle.field.player.party[0];
    expect(moveIds(smeargle)).toEqual([id('spore'), id('splash')]);
    expect(smeargle.moves[0].pp).toBe(15);
    expect(h.events('move:slot')).toEqual([expect.objectContaining({ permanent: true })]);
    h.switchTo(1);
    expect(moveIds(smeargle)).toEqual([id('spore'), id('splash')]);
    expect(smeargle.toSpec().moves[0].id).toBe(id('spore'));
  });

  test('fails before the target has used a move', () => {
    const h = duel(['sketch'], { level: 20 }, { species: 'smeargle' });
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(moveIds(h.player())).toEqual([id('sketch')]);
  });
});

describe('Transform', () => {
  test("copies the target's forme", () => {
    const h = duel(['transform'], { moves: ['tackle'], species: 'deoxys', spec: { forme: 'SPEED' } }, { species: 'ditto' });
    h.fight(0);
    expect(h.events('transform')[0]).toMatchObject({ species: 386, forme: 'SPEED' });
    expect(h.player().view().forme).toBe('SPEED');
  });

  test('copies species, types, stats, stages, ability and moves (5 PP); keeps HP and name', () => {
    const h = duel(['transform'], { moves: ['swords dance', 'tackle'] }, { species: 'ditto', spec: { hp: 50 } });
    h.fight(0);
    const ditto = h.player();
    const foe = h.enemy();
    expect(texts(h)).toContain('DITTO transformed into KANGASKHAN!');
    expect(ditto.species.id).toBe(foe.species.id);
    expect(ditto.types).toEqual(foe.types);
    expect(ditto.ability).toBe(foe.ability);
    expect(ditto.stats.attack).toBe(foe.stats.attack);
    expect(ditto.stats.hp).not.toBe(foe.stats.hp);
    expect(ditto.hp).toBe(50);
    expect(moveIds(ditto)).toEqual([id('swords dance'), id('tackle')]);
    expect(ditto.moves.map(m => m.pp)).toEqual([5, 5]);
    expect(ditto.hasTag('TRANSFORMED')).toBe(true);
    expect(h.events('transform')).toEqual([expect.objectContaining({ battlerIndex: 0, target: 1, species: foe.species.id })]);
  });

  test('copies the stat stages the target has when it transforms', () => {
    const h = duel(['transform', 'splash'], { moves: ['swords dance'], level: 20 }, { species: 'ditto' });
    h.fight(1).fight(0);
    expect(h.player().stages.attack).toBe(2);
  });

  test('everything reverts on switch-out, and the copied moves did not use its PP', () => {
    const h = duel(['transform'], { moves: ['splash'] }, { species: 'ditto', bench: [mon('pikachu', 50, ['tackle'])] });
    h.fight(0).fight(0);
    const ditto = h.battle.field.player.party[0];
    expect(ditto.moves[0].pp).toBe(4);
    h.switchTo(1);
    expect(ditto.species.species.toUpperCase()).toBe('DITTO');
    expect(ditto.types).toEqual(ditto.species.types);
    expect(moveIds(ditto)).toEqual([id('transform')]);
    expect(ditto.moves[0].pp).toBe(ditto.moves[0].maxPp - 1);
    expect(ditto.hasTag('TRANSFORMED')).toBe(false);
  });

  test('fails on a target that has transformed', () => {
    const h = duel(['transform'], { species: 'ditto', moves: ['transform'], level: 70 }, { species: 'ditto' });
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });
});

describe('Role Play / Skill Swap', () => {
  test("Role Play copies the target's ability", () => {
    const h = duel(['role play']);
    h.fight(0);
    expect(texts(h)).toContain("MEW copied Wild KANGASKHAN's EARLY BIRD!");
    expect(h.player().ability).toBe('EARLY_BIRD');
    expect(h.events('ability:change')).toEqual([{ ...h.events('ability:change')[0], battlerIndex: 0, ability: 'EARLY_BIRD' }]);
  });

  test('Role Play fails on Wonder Guard', () => {
    const h = duel(['role play'], { species: 'shedinja' });
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('Skill Swap swaps abilities; both go back on switch-out', () => {
    const h = duel(['skill swap'], {}, { bench: [mon('pikachu', 50, ['tackle'])] });
    const mine = h.player().ability;
    h.fight(0);
    expect(texts(h)).toContain('MEW swapped abilities with its opponent!');
    expect(h.player().ability).toBe('EARLY_BIRD');
    expect(h.enemy().ability).toBe(mine);
    const mew = h.player();
    h.switchTo(1);
    expect(mew.ability).toBe(mine);
  });
});
