/** A mon view for the party widget tests. */
export function monView(i = 0, over = {}) {
  return {
    partyIndex: i, name: `MON${i}`, species: 252 + i, speciesName: 'treecko', level: 5 + i, gender: i % 2 ? 'FEMALE' : 'MALE',
    shiny: false, hp: 20, maxHp: 20, status: null, types: ['GRASS'], exp: 120, expLevel: 100, expNext: 200,
    stats: { attack: 11, defense: 9, spAttack: 12, spDefense: 10, speed: 13 },
    ivs: { hp: 31, attack: 20, defense: 10, spAttack: 5, spDefense: 0, speed: 15 },
    evs: { hp: 4, attack: 255, defense: 0, spAttack: 0, spDefense: 0, speed: 252 },
    nature: 'ADAMANT', ability: 'OVERGROW', abilityDescription: 'Ups GRASS moves in a pinch.', item: null,
    selectable: true, pokerus: null,
    moves: [
      { name: 'POUND', type: 'NORMAL', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35,
        description: 'Pounds the foe with forelegs or tail.' },
      { name: 'LEER', type: 'NORMAL', category: 'status', power: null, accuracy: 100, pp: 2, maxPp: 30,
        description: 'Frightens the foe with a leer to lower DEFENSE.' },
    ],
    ...over,
  };
}
