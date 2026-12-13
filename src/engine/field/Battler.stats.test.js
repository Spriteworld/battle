import { storedStats } from '@spriteworld/data';
import Battler from './Battler.js';

describe('Battler.computeStats', () => {
  test('matches the party screen (data storedStats) in every gen, incl. Gen 1/2 HP DVs', () => {
    const ivs = { hp: 15, attack: 6, defense: 9, spAttack: 3, spDefense: 15, speed: 12 };
    const evs = { hp: 2000, attack: 500, defense: 0, spAttack: 900, spDefense: 900, speed: 100 };
    for (const gen of [1, 2, 3]) {
      const b = new Battler({ species: 'venusaur', level: 57, nature: 'MODEST', ivs, evs, moves: ['tackle'] }, gen);
      const { special, ...battle } = b.stats;
      expect(battle).toEqual(storedStats({ species: 'venusaur', level: 57, nature: 'MODEST', ivs, evs }, gen));
      if (gen === 1) expect(special).toBe(battle.spAttack);
    }
  });

  test('Shedinja has 1 max HP in battle', () => {
    const b = new Battler({ species: 'shedinja', level: 50, ivs: { hp: 31 }, moves: ['scratch'] }, 3);
    expect(b.maxHp).toBe(1);
  });
});
