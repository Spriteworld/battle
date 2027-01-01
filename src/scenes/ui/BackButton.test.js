import BackButton from './BackButton.js';
import InputController from '../input/InputController.js';
import { getTheme } from './themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const RECT = { x: 4, y: 153, width: 36, height: 14 };

function makeButton(opts = {}) {
  const { scene } = fakeScene();
  const input = new InputController();
  const button = new BackButton(scene, RECT, { theme: getTheme('dark'), input, ...opts });
  const zone = button.list.find(o => o.constructor.name === 'Zone');
  return { scene, input, button, zone };
}

describe('BackButton', () => {
  test('starts hidden, with its label and a clickable zone over the whole button', () => {
    const { button, zone } = makeButton({ label: 'BACK' });
    expect(button.visible).toBe(false);
    expect(button.label).toBe('BACK');
    expect([button.x, button.y]).toEqual([4, 153]);
    expect([zone.width, zone.height]).toEqual([36, 14]);
    expect(zone.input?.enabled).toBe(true);
  });

  test('a click sends cancel to the active handler while it shows', () => {
    const { button, zone, input } = makeButton();
    const got = [];
    input.push(a => got.push(a));
    zone.emit('pointerdown', { button: 0 });
    expect(got).toEqual([]); // hidden: nothing
    button.setVisible(true);
    zone.emit('pointerdown', { button: 0 });
    expect(got).toEqual(['cancel']);
  });

  test('hovering highlights the label; hiding clears it', () => {
    const { button, zone } = makeButton();
    const theme = getTheme('dark');
    const text = button.list.find(o => o.text === 'BACK');
    button.setVisible(true);
    zone.emit('pointerover');
    expect(text.style.color).toBe(theme.text.windowSelected.color);
    const wash = () => button.list[button.list.indexOf(zone) - 1];
    expect(wash().visible).toBe(true);
    button.setRect({ ...RECT, width: 50 });
    expect([wash().visible, wash().width]).toEqual([true, 46]);
    button.setVisible(false);
    expect(text.style.color).toBe(theme.text.window.color);
    expect(wash().visible).toBe(false);
  });

  test('setRect moves and resizes it with its zone; setTheme re-skins it', () => {
    const { button, zone } = makeButton();
    button.setRect({ x: 10, y: 20, width: 50, height: 16 });
    expect([button.x, button.y, zone.width, zone.height]).toEqual([10, 20, 50, 16]);
    expect(() => button.setTheme(getTheme('light'))).not.toThrow();
  });
});
