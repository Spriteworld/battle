import SideEffectsView from './SideEffectsView.js';
import { battleLayout } from './layout.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const dark = getTheme('dark');
const single = battleLayout('single', { player: 1, enemy: 1 });

function make() {
  const fake = fakeScene();
  const fx = new SideEffectsView(fake.scene, single, { theme: dark });
  return { ...fake, fx };
}

const view = (conds = {}, battlers = {}) => ({ sideConditions: { 0: conds[0] ?? {}, 1: conds[1] ?? {} }, battlers });

describe('SideEffectsView', () => {
  test('nothing up draws nothing', () => {
    const { fx } = make();
    fx.sync(view());
    expect(fx.ids).toEqual([]);
  });

  test('Light Screen and Reflect on a side: two panels, stepped, in front of that side\'s Pokémon, fading in', () => {
    const { fx } = make();
    fx.sync(view({ 1: { LIGHT_SCREEN: { turns: 5 }, REFLECT: { turns: 5 } } }));
    expect(fx.ids).toEqual(['side:1:LIGHT_SCREEN', 'side:1:REFLECT']);
    const ls = fx.effects.get('side:1:LIGHT_SCREEN').root;
    const rf = fx.effects.get('side:1:REFLECT').root;
    expect(ls.alpha).toBe(0);
    expect(ls.depth).toBeGreaterThan(single.battlers[1].depth);
    expect(ls.depth).toBeLessThan(single.battlers[0].depth);
    expect(rf.depth).toBeGreaterThan(ls.depth);
    expect(fx.effects.get('side:1:REFLECT').desc.panelIndex).toBe(1);
  });

  test('a screen ending fades out, then is gone; one left behind moves to the front panel', async () => {
    const { fx, clock } = make();
    fx.sync(view({ 0: { LIGHT_SCREEN: { turns: 1 }, REFLECT: { turns: 3 } } }));
    const ls = fx.effects.get('side:0:LIGHT_SCREEN').root;
    fx.sync(view({ 0: { REFLECT: { turns: 2 } } }));
    expect(fx.ids).toEqual(['side:0:REFLECT']);
    expect(fx.effects.get('side:0:REFLECT').desc.panelIndex).toBe(0);
    await clock.run({ ms: 1000 });
    expect(ls.destroyed).toBe(true);
  });

  test('the same conditions twice change nothing (turn counts don\'t redraw)', () => {
    const { fx } = make();
    fx.sync(view({ 1: { REFLECT: { turns: 5 } } }));
    const root = fx.effects.get('side:1:REFLECT').root;
    fx.sync(view({ 1: { REFLECT: { turns: 4 } } }));
    expect(fx.effects.get('side:1:REFLECT').root).toBe(root);
  });

  test('Spikes sit on the ground, three a layer; another layer redraws', () => {
    const { fx } = make();
    fx.sync(view({ 1: { SPIKES: { layers: 1 } } }));
    const one = fx.effects.get('side:1:SPIKES');
    expect(one.root.depth).toBe(2);
    const triangles = r => r.list[0].commands.filter(c => c[0] === 'fillTriangle').length;
    expect(triangles(one.root)).toBe(6);
    fx.sync(view({ 1: { SPIKES: { layers: 2 } } }));
    expect(triangles(fx.effects.get('side:1:SPIKES').root)).toBe(12);
  });

  test('Safeguard glows; Mist drifts as particles', () => {
    const { fx } = make();
    fx.sync(view({ 0: { SAFEGUARD: { turns: 5 }, MIST: { turns: 5 } } }));
    expect(fx.ids).toEqual(['side:0:SAFEGUARD', 'side:0:MIST']);
    expect(fx.effects.get('side:0:MIST').emitter.texture.key).toBe('fx-mist');
  });

  test('Gen 1 screens and Mist are on one Pokémon, and go with it', () => {
    const { fx } = make();
    const b = { battlerIndex: 0, side: 0, active: true, tags: ['REFLECT_GEN1', 'MIST_GEN1', 'CONFUSED'] };
    fx.sync(view({}, { 0: b }));
    expect(fx.ids).toEqual(['battler:0:REFLECT', 'battler:0:MIST']);
    fx.sync(view({}, { 0: { ...b, active: false } }));
    expect(fx.ids).toEqual([]);
  });

  test('a new layout or theme redraws everything; destroy clears it', () => {
    const { fx } = make();
    fx.sync(view({ 1: { REFLECT: { turns: 5 } } }));
    const old = fx.effects.get('side:1:REFLECT').root;
    fx.setLayout(battleLayout('single', { player: 1, enemy: 1 }, { width: 512, height: 216 }));
    expect(old.destroyed).toBe(true);
    const next = fx.effects.get('side:1:REFLECT').root;
    fx.setTheme(getTheme('light'));
    expect(next.destroyed).toBe(true);
    const last = fx.effects.get('side:1:REFLECT').root;
    fx.destroy();
    expect(last.destroyed).toBe(true);
    expect(fx.ids).toEqual([]);
  });
});
