import BattleField from './BattleField.js';
import BattleSide from './BattleSide.js';
import Battler from './Battler.js';
import BattlerView, { viewOf } from './BattlerView.js';

/** A placed player Pikachu against an enemy Rattata, in the given generation. */
function field(generation = 3, player = {}) {
  const mk = (index, spec) => new BattleSide({ index, party: [{ level: 20, moves: ['tackle', 'growl'], ...spec }] }, 1, generation);
  const p = mk(0, { species: 'pikachu', item: 'oran_berry', ...player });
  const e = mk(1, { species: 'rattata' });
  const f = new BattleField([p, e]);
  f.place(p, 0, 0);
  f.place(e, 0, 0);
  return { f, pika: viewOf(f.battler(0)), rat: viewOf(f.battler(1)) };
}

describe('BattlerView', () => {
  test('reads position, side and slot; off the field the slot is -1', () => {
    const { pika, rat } = field();
    expect([pika.index, pika.side, pika.slot]).toEqual([0, 'player', 0]);
    expect([rat.index, rat.side, rat.slot]).toEqual([1, 'enemy', 0]);
    const bench = new BattlerView(new Battler({ species: 'pikachu', level: 5, moves: ['tackle'] }, 3));
    expect(bench.slot).toBe(-1);
    expect(bench.side).toBe('enemy'); // no side yet
  });

  test('reads live battler state', () => {
    const { pika, f } = field();
    const b = f.battler(0);
    expect(pika.level).toBe(20);
    expect(pika.hp).toBe(pika.maxHp);
    expect(pika.types).toEqual(b.types);
    expect(pika.item).toBe('oran_berry');
    expect(pika.holdEffect).toBe(b.holdEffect);
    expect(pika.holdParam).toBe(b.holdParam);
    expect(pika.nature).toBe('HARDY');
    expect([pika.status, pika.statusTurns, pika.fainted]).toEqual([b.status, b.statusTurns, false]);
    expect(pika.moveIds).toEqual(b.moves.map(m => m.id));
    expect(pika.moveSlots[0]).toEqual({ id: b.moves[0].id, pp: 35, maxPp: 35 });
    expect(pika.baseStats).toBe(b.baseSpecies.baseStats);
    expect(pika.stats).toBe(b.stats);
    expect(Object.keys(pika.ivs)).toEqual(['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense']);
    expect(pika.weight).toBeGreaterThan(0);
    expect(pika.form).toBeNull();
    expect(pika.species).toBe(b.species.species);
    expect([pika.hasTag('SUBSTITUTE'), pika.getTag('SUBSTITUTE')]).toEqual([b.hasTag('SUBSTITUTE'), b.getTag('SUBSTITUTE')]);
    expect(pika.turnDamage).not.toBe(b.turn.moveDamage);
    b.hp = 1;
    expect(pika.hp).toBe(1);
  });

  test('reads per-switch-in and per-turn state', () => {
    const { pika, f } = field();
    const b = f.battler(0);
    b.summon.lastMoveId = 'tackle';
    b.summon.lastTakenMoveId = 'growl';
    b.summon.lastHitMoveType = 'ELECTRIC';
    b.summon.firstTurn = 2;
    b.summon.form = 'SUNNY';
    b.turn.acted = true;
    b.battleData.knockedOff = true;
    b.battleData.usedItem = 'oran_berry';
    expect([pika.lastMoveId, pika.lastTakenMoveId, pika.lastHitMoveType]).toEqual(['tackle', 'growl', 'ELECTRIC']);
    expect([pika.isFirstTurn, pika.form, pika.actedThisTurn]).toEqual([true, 'SUNNY', true]);
    expect([pika.knockedOff, pika.usedItem]).toEqual([true, 'oran_berry']);
    expect(pika.hitThisTurnBy).toBe(b.turn.hitBy);
    expect([pika.turnsOnField, pika.friendship, pika.gender, pika.passive, pika.ability])
      .toEqual([b.summon.turnsOnField, b.friendship, b.gender, b.passive, b.ability]);
  });

  test('Gen 1 mirrors the Special stage; no nature before Gen 3', () => {
    const { pika, f } = field(1);
    f.battler(0).stages.spAttack = 2;
    expect(pika.stages.special).toBe(2);
    expect(pika.nature).toBeNull();
    expect(field(3).pika.stages.special).toBeUndefined();
  });

  test('viewOf caches one view per battler', () => {
    const { f, pika } = field();
    expect(viewOf(f.battler(0))).toBe(pika);
    expect(Object.keys(f.battler(0))).not.toContain('_view');
    expect(Object.keys(pika)).not.toContain('battler');
  });
});
