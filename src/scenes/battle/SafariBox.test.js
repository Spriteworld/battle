import SafariBox from './SafariBox.js';
import { battleLayout } from './layout.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

describe('SafariBox', () => {
  test('shows the balls left in the player\'s info box spot, and moves and re-themes', () => {
    const { scene } = fakeScene();
    const spot = battleLayout('single', { player: 1, enemy: 1 }).infos[0];
    const box = new SafariBox(scene, spot, { theme: getTheme('dark'), balls: 30 });
    const text = () => box.list.map(o => o.text).filter(Boolean);
    expect([box.x, box.y]).toEqual([spot.x, spot.y]);
    expect(text()).toEqual(['SAFARI BALLS', 'Left: 30']);
    expect(box.setBalls(29).balls).toBe(29);
    box.setTheme(getTheme('light')).place({ x: 5, y: 6 });
    expect(text()).toEqual(['SAFARI BALLS', 'Left: 29']);
    expect([box.x, box.y]).toEqual([5, 6]);
  });
});
