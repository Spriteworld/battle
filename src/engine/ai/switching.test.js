import { VOLATILE } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { matchupScore, switchCommand } from './switching.js';
import { chooseCommand, aiFor } from './EnemyAI.js';

const charmander = () => mon('charmander', 20, ['ember']);
const bulbasaur = () => mon('bulbasaur', 20, ['vine_whip']);
const squirtle = () => mon('squirtle', 20, ['water_gun']);

const battle = (enemy, o = {}) => new BattleHarness({
  generation: 3, type: o.type ?? 'trainer', seed: 1, format: o.format ?? 'single',
  player: o.player ?? [charmander()],
  enemy,
  enemySide: { ai: o.ai ?? 'trainer', aiFlags: o.aiFlags ?? [] },
}).start();

describe('matchupScore', () => {
  test('a Water type fares better against a Fire type than a Grass type does', () => {
    const h = battle([bulbasaur(), squirtle()]);
    const foe = h.player();
    const [bulba, squirt] = h.battle.field.enemy.party;
    // Bulbasaur: def 1/2, atk 0.5 × 1.5 STAB, slower → 1.25. Squirtle: def 2, atk 2 × 1.5, slower → 5.
    expect(matchupScore(h.battle, bulba, foe)).toBeCloseTo(1.25);
    expect(matchupScore(h.battle, squirt, foe)).toBeCloseTo(5);
  });
});

describe('AI switching', () => {
  test('a trainer switches to the counter at 3× the active matchup', () => {
    const h = battle([bulbasaur(), squirtle()]);
    expect(chooseCommand(h.battle, h.enemy())).toEqual({ type: 'switch', slot: 0, partyIndex: 1 });
    expect(h.battle.field.enemy.aiSwitches).toBe(1);
  });

  test('the switch plays out in the turn, before the moves', () => {
    const h = battle([bulbasaur(), squirtle()]);
    h.fight(0);
    expect(h.events('switch:out')).toEqual([expect.objectContaining({ side: 1, partyIndex: 0 })]);
    expect(h.enemy().name).toBe('SQUIRTLE');
  });

  test('without the switching flag (removed, gen_1, random) it fights', () => {
    for (const o of [{ aiFlags: ['-switching'] }, { ai: 'gen_1' }, { ai: 'random' }]) {
      const h = battle([bulbasaur(), squirtle()], o);
      expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    }
  });

  test('never when trapped', () => {
    const h = battle([bulbasaur(), squirtle()]);
    h.enemy().summon.tags[VOLATILE.TRAPPED] = { sourceIndex: 0 };
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
  });

  test('the dampener: after switches in a row the counter has to be much better; each turn without one counts down', () => {
    const h = battle([bulbasaur(), squirtle()]);
    const side = h.battle.field.enemy;
    // Two switches in a row: 5 × (1 − 0.1^½) ≈ 3.42 < 3 × 1.25.
    side.aiSwitches = 2;
    expect(switchCommand(h.battle, h.enemy(), aiFor(h.enemy()), 0)).toBeNull();
    expect(side.aiSwitches).toBe(1);
    // One: 5 × 0.9 = 4.5 ≥ 3.75.
    expect(switchCommand(h.battle, h.enemy(), aiFor(h.enemy()), 0)).toMatchObject({ partyIndex: 1 });
  });

  test('boss: switches at 2× instead of 3×', () => {
    const h = battle([bulbasaur(), squirtle()], { ai: 'gym_leader' });
    h.battle.field.enemy.aiSwitches = 2;
    // 3.42 ≥ 2 × 1.25.
    expect(chooseCommand(h.battle, h.enemy())).toMatchObject({ type: 'switch', partyIndex: 1 });
  });

  test('a wild Pokémon never switches', () => {
    const h = battle([bulbasaur(), squirtle()], { type: 'wild', format: 'double', player: [charmander(), charmander()] });
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
  });

  test('doubles: two Pokémon never pick the same bench member', () => {
    const h = battle([bulbasaur(), bulbasaur(), squirtle()], { format: 'double', player: [charmander(), charmander()] });
    const [a, b] = h.enemies();
    const first = chooseCommand(h.battle, a);
    expect(first).toMatchObject({ type: 'switch', partyIndex: 2 });
    h.battle.commands.set(a.battlerIndex, { ...first, battlerIndex: a.battlerIndex });
    expect(chooseCommand(h.battle, b).type).toBe('fight');
  });

  test('a boss\'s extra actions never switch', () => {
    const h = battle([bulbasaur(), squirtle()]);
    expect(chooseCommand(h.battle, h.enemy(), { fightOnly: true }).type).toBe('fight');
    expect(h.battle.field.enemy.aiSwitches).toBe(0);
  });
});

describe('AI replacements', () => {
  const faintLead = o => {
    const h = battle([mon('magikarp', 2, ['splash']), bulbasaur(), squirtle()], { ...o, player: [mon('charmander', 30, ['ember'])] });
    h.fight(0);
    return h;
  };

  test('with switching, the best matchup comes in', () => {
    const h = faintLead();
    expect(h.enemy().name).toBe('SQUIRTLE');
  });

  test('without it, the first benched Pokémon', () => {
    const h = faintLead({ aiFlags: ['-switching'] });
    expect(h.enemy().name).toBe('BULBASAUR');
  });

  test('equal best scores are settled by the aiSwitch roll', () => {
    const h = battle([mon('magikarp', 2, ['splash']), squirtle(), squirtle()], { player: [mon('charmander', 30, ['ember'])] });
    h.rng.force('aiSwitch', 1);
    h.fight(0);
    expect(h.battle.field.enemy.slots[0]).toBe(2);
  });
});
