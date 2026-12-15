import { statChangeFx, terastallizeFx, teraSparkle, STAT_FRAMES, TERASTALLIZE_FRAMES } from './pokerogueFx.js';
import { applyTeraLook, TERA_PIPELINE } from './teraPipeline.js';
import { teraColor } from './teraTypes.js';
import { EFFECTS } from './assets.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

/** A fake scene, a 96×96 sprite at 2× and a view with BattleFieldView's timing helpers. */
function setup({ webgl = true, textures } = {}) {
  const fake = fakeScene({ textures });
  if (webgl) fake.scene.game.renderer = { gl: {} };
  const view = {
    scene: fake.scene,
    tween: config => new Promise(resolve => fake.scene.tweens.add({ ...config, onComplete: resolve })),
    wait: n => new Promise(resolve => fake.scene.time.delayedCall(n, resolve)),
  };
  const sprite = fake.scene.add.image(100, 200, 'pokemon-front-25').setSize(96, 96).setScale(2).setOrigin(0.5, 0.9).setDepth(10);
  return { ...fake, view, sprite };
}
const added = (displayList, Type) => displayList.filter(o => o.constructor.name === Type);

describe('statChangeFx', () => {
  test('a rise scrolls the red pattern up over the Pokémon, masked to it, then clears it', async () => {
    const { view, sprite, clock, displayList } = setup();
    const done = statChangeFx(view, sprite, true);
    const [tile] = added(displayList, 'TileSprite');
    expect(tile).toMatchObject({ x: 100, y: 200, width: 96, height: 96, scaleX: 2, originY: 0.9, depth: 10.1, alpha: 0 });
    expect(tile.texture.key).toBe(EFFECTS.stats.key);
    expect(tile.frame.name).toBe(STAT_FRAMES.up);
    expect(tile.mask.bitmapMask).toBe(sprite);
    await clock.run({ ms: 250 });
    expect(tile.alpha).toBeCloseTo(0.8375);
    await clock.run();
    await expect(done).resolves.toBe(true);
    expect(tile.tilePositionY).toBe(160);
    expect(tile.destroyed).toBe(true);
    expect(tile.mask.destroyed).toBe(true);
    expect(clock.now).toBe(2000);
  });

  test('a drop scrolls the blue pattern down', async () => {
    const { view, sprite, clock, displayList } = setup();
    const done = statChangeFx(view, sprite, false);
    const [tile] = added(displayList, 'TileSprite');
    expect(tile.frame.name).toBe(STAT_FRAMES.down);
    await clock.run();
    await done;
    expect(tile.tilePositionY).toBe(-160);
  });

  test('does nothing without WebGL or the texture', async () => {
    await expect(statChangeFx(setup({ webgl: false }).view, setup().sprite, true)).resolves.toBe(false);
    const noTex = setup({ textures: k => k !== EFFECTS.stats.key });
    await expect(statChangeFx(noTex.view, noTex.sprite, true)).resolves.toBe(false);
  });
});

describe('terastallizeFx', () => {
  test('plays the 19 frames of the graphic over the Pokémon, then the white flash, and cleans up', async () => {
    const { view, sprite, clock, displayList } = setup();
    const done = terastallizeFx(view, sprite);
    const [, graphic, white] = added(displayList, 'Image');
    expect(graphic.texture.key).toBe(EFFECTS.terastallize.key);
    // 20 px above the middle of the sprite: its top is 200 − 192 × 0.9.
    expect(graphic.x).toBe(100);
    expect(graphic.y).toBeCloseTo(200 - 192 * 0.9 + 96 - 40);
    expect(graphic).toMatchObject({ visible: true, scaleX: 2 });
    expect(graphic.alpha).toBeCloseTo(150 / 255);
    expect(white).toMatchObject({ tintFill: true, tint: 0xffffff, alpha: 0 });
    await clock.run({ ms: 2 * 50 });
    expect(graphic.frame.name).toBe(1);
    expect(graphic.scaleX).toBeCloseTo(1.4);
    await clock.run({ ms: 8 * 50 });
    expect(white.alpha).toBeCloseTo(100 / 255);
    await clock.run({ ms: 6 * 50 });
    expect(graphic.visible).toBe(false);
    expect(white.alpha).toBe(1);
    await clock.run();
    await done;
    expect(clock.now).toBe(TERASTALLIZE_FRAMES.length * 50);
    expect(graphic.destroyed && white.destroyed).toBe(true);
  });
});

describe('teraSparkle', () => {
  test('adds a sparkle at an opaque pixel and removes it after the animation', async () => {
    const { scene, sprite, clock, displayList } = setup();
    const [sparkle] = teraSparkle(scene, [sprite], () => 0.5);
    expect(added(displayList, 'Sprite')).toEqual([sparkle]);
    expect(sparkle).toMatchObject({ x: 100 - 96 + 48 * 2, y: 200 - 192 * 0.9 + 48 * 2, scaleX: 2, anim: 'fx-tera-sparkle' });
    expect(scene.anims.created['fx-tera-sparkle']).toMatchObject({ frameRate: 18, hideOnComplete: true });
    expect(scene.anims.created['fx-tera-sparkle'].frames.map(f => f.frame)).toEqual(Array.from({ length: 13 }, (_, i) => String(i)));
    await clock.run();
    expect(sparkle.destroyed).toBe(true);
    expect(clock.now).toBe(1083);
  });

  test('skips a transparent pixel', () => {
    const { scene, sprite } = setup();
    scene.textures.getPixelAlpha = () => 0;
    expect(teraSparkle(scene, [sprite], () => 0.1)).toEqual([]);
  });
});

describe('applyTeraLook', () => {
  test('is off without WebGL pipelines, and takes the look off a sprite', () => {
    const { sprite } = setup();
    expect(applyTeraLook(sprite, 'WATER')).toBe(false);
    sprite.setPostPipeline(TERA_PIPELINE);
    expect(applyTeraLook(sprite, null)).toBe(false);
    expect(sprite.getPostPipeline(TERA_PIPELINE)).toBeNull();
  });

  test('teraColor: PokeRogue\'s type colours, white for Stellar', () => {
    expect(teraColor('WATER')).toEqual([104 / 255, 144 / 255, 240 / 255]);
    expect(teraColor('STELLAR')).toEqual([1, 1, 1]);
    expect(teraColor('???')).toEqual([1, 1, 1]);
  });
});
