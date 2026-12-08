import { resolveVolume, DEFAULT_VOLUME } from './volume.js';

describe('resolveVolume', () => {
  test('uses the defaults when nothing is set', () => {
    expect(resolveVolume()).toEqual(DEFAULT_VOLUME);
    expect(resolveVolume(null)).toEqual({ music: 0.6, sfx: 1 });
  });

  test('keeps the base value for a missing or invalid part', () => {
    expect(resolveVolume({ sfx: 0.3 }, { music: 0.2, sfx: 1 })).toEqual({ music: 0.2, sfx: 0.3 });
    expect(resolveVolume({ music: 'loud', sfx: NaN }, { music: 0.4, sfx: 0.5 })).toEqual({ music: 0.4, sfx: 0.5 });
  });

  test('clamps to 0–1 and reads numeric strings (range inputs)', () => {
    expect(resolveVolume({ music: 2, sfx: -1 })).toEqual({ music: 1, sfx: 0 });
    expect(resolveVolume({ music: '0.25', sfx: '0' })).toEqual({ music: 0.25, sfx: 0 });
  });
});
