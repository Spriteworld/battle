import {
  normalizeEvolutionData, frontSprite, EVOLUTION_TEXT,
} from './sequence.js';

describe('normalizeEvolutionData', () => {
  test('fills defaults', () => {
    const d = normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2 });
    expect(d).toMatchObject({ fromName: '#1', toName: '#2', shiny: false, canCancel: true, music: true, basePath: '/' });
    expect(typeof d.onComplete).toBe('function');
  });

  test('takes the asset root from assets.basePath, then tilesetBaseUrl; empty means /', () => {
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, tilesetBaseUrl: '' }).basePath).toBe('/');
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, tilesetBaseUrl: '/cdn' }).basePath).toBe('/cdn/');
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, tilesetBaseUrl: '/x/', assets: { basePath: './' } }).basePath).toBe('./');
  });

  test('falls back to the default base path (the consumer VITE_ASSETS_URL) before /', () => {
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, tilesetBaseUrl: '' }, 'http://assets.example').basePath).toBe('http://assets.example/');
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, tilesetBaseUrl: '/x' }, 'http://assets.example').basePath).toBe('/x/');
  });

  test('accepts numeric strings and rejects missing species', () => {
    expect(normalizeEvolutionData({ fromSpecies: '4', toSpecies: '5' }).fromSpecies).toBe(4);
    expect(() => normalizeEvolutionData({ fromSpecies: 1 })).toThrow(TypeError);
  });

  test('keeps canCancel false', () => {
    expect(normalizeEvolutionData({ fromSpecies: 1, toSpecies: 2, canCancel: false }).canCancel).toBe(false);
  });
});

describe('frontSprite', () => {
  test('normal and shiny paths', () => {
    expect(frontSprite(25, { basePath: '/' })).toEqual({ key: 'pokemon-front-25', url: '/pokemon/front/25.png' });
    expect(frontSprite(25, { shiny: true, basePath: './' })).toEqual({ key: 'pokemon-front-shiny-25', url: './pokemon/front/shiny/25.png' });
  });
});

describe('EVOLUTION_TEXT', () => {
  test('Gen 3 wording', () => {
    const n = { fromName: 'BULBASAUR', toName: 'IVYSAUR' };
    expect(EVOLUTION_TEXT.start(n)).toBe('What? BULBASAUR is evolving!');
    expect(EVOLUTION_TEXT.done(n)).toBe('Congratulations! Your BULBASAUR evolved into IVYSAUR!');
    expect(EVOLUTION_TEXT.cancelled(n)).toBe('Huh? BULBASAUR stopped evolving!');
  });
});
