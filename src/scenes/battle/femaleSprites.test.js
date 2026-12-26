import fs from 'fs';
import path from 'path';
import { FEMALE_SPRITES, hasFemaleSprite } from './femaleSprites.js';
import { pokemonSprite, pokemonIcon, battleSprites } from './assets.js';
import { frontSprite } from '../evolution/sequence.js';

const ROOT = path.resolve(__dirname, '../../../worlds/_base/pokemon');
const FOLDERS = {
  front: 'front/female', back: 'back/female', frontShiny: 'front/shiny/female', backShiny: 'back/shiny/female',
  icon: 'icons/female', iconShiny: 'icons/shiny/female',
};

describe('FEMALE_SPRITES', () => {
  // The world-base checkout isn't there in every setup (a bare clone without submodules).
  const onDisk = fs.existsSync(ROOT) ? test : test.skip;

  onDisk.each(Object.entries(FOLDERS))('%s lists exactly the numbered files in pokemon/%s', (set, folder) => {
    const ids = fs.readdirSync(path.join(ROOT, folder)).filter(f => /^\d+\.png$/.test(f)).map(f => Number(f.slice(0, -4)));
    expect([...FEMALE_SPRITES[set]].sort((a, b) => a - b)).toEqual(ids.sort((a, b) => a - b));
  });

  test('every female front sprite has a female back to go with it', () => {
    for (const [front, back] of [['front', 'back'], ['frontShiny', 'backShiny']]) {
      const missing = [...FEMALE_SPRITES[front]].filter(id => !FEMALE_SPRITES[back].has(id));
      expect([front, missing]).toEqual([front, []]);
    }
  });

  test('Meowstic has female art in every folder; Bulbasaur in none', () => {
    for (const kind of ['front', 'back', 'icon']) {
      for (const shiny of [false, true]) {
        expect(hasFemaleSprite(678, { kind, shiny })).toBe(true);
        expect(hasFemaleSprite(1, { kind, shiny })).toBe(false);
      }
    }
  });
});

describe('female sprite paths', () => {
  test('a female with female art uses the female/ folder and her own key', () => {
    expect(pokemonSprite(678, { gender: 'FEMALE' })).toEqual({ key: 'pokemon-front-female-678', path: 'pokemon/front/female/678.png' });
    expect(pokemonSprite(678, { back: true, shiny: true, gender: 'F' }))
      .toEqual({ key: 'pokemon-back-shiny-female-678', path: 'pokemon/back/shiny/female/678.png' });
    expect(pokemonIcon(678, { gender: 'female' })).toEqual({ key: 'pokemon-icon-female-678', path: 'pokemon/icons/female/678.png' });
    expect(frontSprite(678, { gender: 'FEMALE', basePath: '/a/' }))
      .toEqual({ key: 'pokemon-front-female-678', url: '/a/pokemon/front/female/678.png' });
  });

  test('a male, a genderless mon or a female without female art uses the plain sprite', () => {
    expect(pokemonSprite(678, { gender: 'MALE' }).path).toBe('pokemon/front/678.png');
    expect(pokemonSprite(678).path).toBe('pokemon/front/678.png');
    expect(pokemonSprite(1, { gender: 'FEMALE' }).path).toBe('pokemon/front/1.png');
    // A male Oinkologne (916) has no back sprite (Gen 9); her female one is ours. Venusaur (3) has no female icon.
    expect(pokemonSprite(916, { back: true, gender: 'MALE' }).path).toBe('pokemon/back/916.png');
    expect(pokemonSprite(916, { back: true, gender: 'FEMALE' }).path).toBe('pokemon/back/female/916.png');
    expect(pokemonIcon(3, { gender: 'FEMALE' }).path).toBe('pokemon/icons/3.png');
  });

  test('battleSprites loads a female battler\'s own sprites and icon', () => {
    const state = { sides: [
      { index: 0, party: [{ species: 678, gender: 'FEMALE' }] },
      { index: 1, party: [{ species: 678, gender: 'MALE' }] },
    ] };
    expect(battleSprites(state).map(s => s.path).sort()).toEqual([
      'pokemon/back/678.png', 'pokemon/back/female/678.png', 'pokemon/front/678.png', 'pokemon/front/female/678.png',
      'pokemon/icons/female/678.png',
    ]);
  });
});
