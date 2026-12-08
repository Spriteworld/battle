import Pill from './Pill.js';
import Tooltip from '../ui/Tooltip.js';
import { PILL } from './layout.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const dark = getTheme('dark');

function make(opts = {}) {
  const { scene } = fakeScene();
  const tooltip = new Tooltip(scene, { theme: dark, bounds: { x: 0, y: 0, width: 384, height: 216 } });
  const pill = new Pill(scene, { theme: dark, tooltip, ...opts });
  scene.add.existing(pill);
  return { scene, tooltip, pill };
}

const fills = pill => pill._bg.commands.filter(c => c[0] === 'fillStyle');

describe('Pill', () => {
  test('sizes to its label and fills with its tone', () => {
    const { pill } = make();
    pill.set({ label: 'ATK+2', tone: 'up', tooltip: 'Attack: +2 stages' });
    expect(pill.desc.label).toBe('ATK+2');
    expect(pill._text.text).toBe('ATK+2');
    expect(pill.pillWidth).toBe(Math.ceil(pill._text.displayWidth) + PILL.padX * 2);
    expect(fills(pill).at(-1)[1]).toBe(dark.indicators.pill.up);
    expect(pill._hit.width).toBe(pill.pillWidth);
  });

  test('a screen tone uses the screen colour; a light fill gets dark text without a shadow', () => {
    const { pill } = make();
    pill.set({ label: 'L.SCRN 5', tone: 'LIGHT_SCREEN' });
    expect(fills(pill).at(-1)[1]).toBe(dark.indicators.screen.LIGHT_SCREEN);
    expect(pill._text.style.color).toBe('#202028');
    pill.set({ label: 'SEED', tone: 'seed' });
    expect(pill._text.style.color).toBe(dark.text.pill.color);
  });

  test('an unknown tone falls back to neutral', () => {
    const { pill } = make();
    pill.set({ label: '?', tone: 'nope' });
    expect(fills(pill).at(-1)[1]).toBe(dark.indicators.pill.neutral);
  });

  test('hovering shows its tooltip', () => {
    const { pill, tooltip } = make();
    pill.set({ label: 'SEED', tone: 'seed', tooltip: 'Leech Seed' });
    pill._hit.emit('pointerover');
    expect(tooltip.visible).toBe(true);
    expect(tooltip.text).toBe('Leech Seed');
  });

  test('setTheme redraws in the new colours', () => {
    const { pill } = make();
    const light = getTheme('light');
    pill.set({ label: 'DEF-1', tone: 'down' });
    pill.setTheme(light);
    expect(fills(pill).at(-1)[1]).toBe(light.indicators.pill.down);
  });
});
