import * as api from './index.js';
import * as engine from './engine/index.js';
import * as scenes from './scenes/index.js';

describe('the public entry', () => {
  test('re-exports the engine and the scene layer, every name defined', () => {
    expect(Object.keys(api).sort()).toEqual([...new Set([...Object.keys(engine), ...Object.keys(scenes)])].sort());
    expect(Object.entries(api).filter(([, v]) => v === undefined).map(([k]) => k)).toEqual([]);
  });

  test('has the scenes and widgets a consumer registers or reuses', () => {
    for (const name of ['BattleScene', 'EvolutionScene', 'preloadBattleAssets', 'Window', 'Menu', 'MessageBox',
      'InputController', 'CommandFlow', 'BattleInfo', 'BattleFieldView', 'PartyScreen', 'SummaryScreen', 'MonCard',
      'MonDetailPane', 'FightMenu', 'AbilityBar']) {
      expect(typeof api[name]).toBe('function');
    }
    expect(api.SCENE_KEY).toEqual(expect.any(String));
  });
});
