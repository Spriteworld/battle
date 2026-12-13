import Phaser from 'phaser';
import DamageNumbers, {
  damageNumberLook, damageNumberSpot, DAMAGE_NUMBER_COLORS, DAMAGE_NUMBER_DEPTH,
} from './DamageNumbers.js';
import { getTheme } from '../ui/themes.js';
import { TEXT_RESOLUTION } from '../ui/screen.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const dark = getTheme('dark');

/** A visible sprite standing on its feet at 100, 120, 64 px tall. */
const sprite = (over = {}) => ({ x: 100, y: 120, displayHeight: 64, originY: 1, visible: true, ...over });

function make(opts) {
  const fake = fakeScene();
  return { ...fake, numbers: new DamageNumbers(fake.scene, dark, opts) };
}

const texts = displayList => displayList.filter(o => o instanceof Phaser.GameObjects.Text);

describe('damageNumberLook', () => {
  test('a normal hit is white', () => {
    expect(damageNumberLook({ amount: 12 })).toEqual({ text: '12', color: DAMAGE_NUMBER_COLORS.normal, size: 16 });
  });

  test('super effective is orange, not very effective grey', () => {
    expect(damageNumberLook({ amount: 30, effectiveness: 2 }).color).toBe(DAMAGE_NUMBER_COLORS.strong);
    expect(damageNumberLook({ amount: 3, effectiveness: 0.5 }).color).toBe(DAMAGE_NUMBER_COLORS.weak);
  });

  test('a critical hit is bigger and red, even when it is super effective', () => {
    const look = damageNumberLook({ amount: 40, crit: true, effectiveness: 2 });
    expect(look.color).toBe(DAMAGE_NUMBER_COLORS.crit);
    expect(look.size).toBeGreaterThan(damageNumberLook({ amount: 40 }).size);
  });

  test('other damage is plain white and smaller; a heal is green with a +', () => {
    const attack = damageNumberLook({ amount: 9 });
    expect(damageNumberLook({ amount: 3, style: 'plain', crit: true, effectiveness: 2 }))
      .toEqual({ text: '3', color: DAMAGE_NUMBER_COLORS.normal, size: expect.any(Number) });
    expect(damageNumberLook({ amount: 3, style: 'plain' }).size).toBeLessThan(attack.size);
    expect(damageNumberLook({ amount: 12, style: 'heal' }))
      .toEqual({ text: '+12', color: DAMAGE_NUMBER_COLORS.heal, size: damageNumberLook({ amount: 3, style: 'plain' }).size });
  });
});

describe('damageNumberSpot', () => {
  test('the first number starts low on the body, rising from there', () => {
    expect(damageNumberSpot(sprite(), 0)).toEqual({ x: 100, y: 120 - 64 * 0.3 });
  });

  test('more numbers on one Pokémon fan out instead of stacking', () => {
    const spots = [0, 1, 2, 3].map(i => damageNumberSpot(sprite(), i));
    const keys = new Set(spots.map(s => `${s.x},${s.y}`));
    expect(keys.size).toBe(4);
  });
});

describe('DamageNumbers.pop', () => {
  test('pops the number up over the sprite, above the info boxes, then fades it away', async () => {
    const { numbers, clock, displayList } = make();
    const text = numbers.pop(1, sprite(), { amount: 25, effectiveness: 2 });
    expect(text.text).toBe('25');
    expect(text.style.color).toBe(DAMAGE_NUMBER_COLORS.strong);
    expect(text.style.stroke).toBe(DAMAGE_NUMBER_COLORS.outline);
    expect(text.depth).toBe(DAMAGE_NUMBER_DEPTH);
    expect(text.x).toBe(100);
    const startY = text.y;
    expect(text.scale).toBeLessThan(1 / TEXT_RESOLUTION); // it starts small …
    expect(numbers.count(1)).toBe(1);
    await clock.run({ ms: 140 });
    expect(text.y).toBeLessThan(startY); // … and pops up
    await clock.run();
    expect(text.active).toBe(false); // gone once it has faded
    expect(text.alpha).toBe(0);
    expect(numbers.count(1)).toBe(0);
    expect(texts(displayList)).toHaveLength(1);
  });

  test('nothing for a hidden sprite or no damage', () => {
    const { numbers } = make();
    expect(numbers.pop(0, sprite({ visible: false }), { amount: 9 })).toBeNull();
    expect(numbers.pop(0, sprite(), { amount: 0 })).toBeNull();
    expect(numbers.pop(0, undefined, { amount: 9 })).toBeNull();
    expect(numbers.count(0)).toBe(0);
  });

  test('a multi-hit move: each hit gets its own number, side by side', () => {
    const { numbers } = make();
    const hits = [4, 5, 4].map(amount => numbers.pop(1, sprite(), { amount }));
    expect(new Set(hits.map(t => `${t.x},${t.y}`)).size).toBe(3);
    expect(numbers.count(1)).toBe(3);
  });

  test('speed shortens the animation', async () => {
    const slow = make();
    const fast = make({ speed: 4 });
    slow.numbers.pop(0, sprite(), { amount: 1 });
    fast.numbers.pop(0, sprite(), { amount: 1 });
    await slow.clock.run();
    await fast.clock.run();
    expect(fast.clock.now).toBeLessThan(slow.clock.now);
  });

  test('clear removes every number still showing', () => {
    const { numbers, scene } = make();
    const a = numbers.pop(0, sprite(), { amount: 3 });
    const b = numbers.pop(1, sprite(), { amount: 7, crit: true });
    numbers.clear();
    expect([a.active, b.active]).toEqual([false, false]);
    expect(numbers.count(0) + numbers.count(1)).toBe(0);
    expect(scene.tweens.active.size).toBe(0);
  });
});
