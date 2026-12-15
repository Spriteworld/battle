import { EFFECTS } from './assets.js';
import { isWebGL } from './teraPipeline.js';

/**
 * PokeRogue's battle effects (pagefaultgames/pokerogue, AGPL-3.0), redrawn in Phaser 3 on a BattleFieldView's sprites:
 * the stat change pattern (stat-stage-change-phase.ts), the Terastallize animation (battle-anims/common-terastallize.json)
 * and the sparkles on a Terastallized Pokémon (pokemon-sprite-tera-sparkle-handler.ts). Times go through the view's
 * `ms` / `wait`, so the battle speed scales them. A PokeRogue field pixel is one sprite texture pixel here.
 */

// ─── Shared ─────────────────────────────────────────────────────────────────

/** Frames of the stat pattern: a rise is red (`atk`), a drop blue (`spd`). */
export const STAT_FRAMES = { up: 2, down: 6 };

/** A sprite's top-left in scene px. */
function topLeft(s) {
  return { x: s.x - s.displayWidth * s.originX, y: s.y - s.displayHeight * s.originY };
}

// ─── Stat change ────────────────────────────────────────────────────────────

/**
 * The stat change: the red (rise) or blue (drop) pattern, masked to the Pokémon, fades in, scrolls 160 px up or
 * down over 1.5 s and fades out. Without WebGL (no bitmap masks) or the texture it returns false and does nothing.
 *
 * @param {import('./BattleFieldView.js').default} view
 * @param {Phaser.GameObjects.Image} s the Pokémon's sprite
 * @param {boolean} up
 * @returns {Promise<boolean>} whether it played
 */
export async function statChangeFx(view, s, up) {
  const scene = view.scene;
  if (!isWebGL(scene) || !scene.add.tileSprite || !scene.textures.exists(EFFECTS.stats.key)) return false;
  const tile = scene.add.tileSprite(s.x, s.y, s.width, s.height, EFFECTS.stats.key, up ? STAT_FRAMES.up : STAT_FRAMES.down)
    .setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY).setDepth(s.depth + 0.1).setAlpha(0);
  const mask = s.createBitmapMask();
  tile.setMask(mask);
  try {
    await view.tween({ targets: tile, alpha: 0.8375, duration: 250 });
    await view.tween({ targets: tile, tilePositionY: up ? 160 : -160, duration: 1500 });
    await view.tween({ targets: tile, alpha: 0, duration: 250 });
  } finally {
    tile.destroy();
    mask.destroy?.();
  }
  return true;
}

// ─── Terastallize ───────────────────────────────────────────────────────────

/**
 * common-terastallize.json, one entry per 50 ms frame: the graphic's `[zoom %, frame, opacity 0–255]` (null: hidden)
 * and how far the Pokémon is washed to white (its tone: +100 for frames 10–15, white for 16–18).
 */
export const TERASTALLIZE_FRAMES = [
  [[100, 0, 150], 0], [[100, 0, 225], 0], [[70, 1, 255], 0], [[70, 1, 255], 0], [[90, 1, 255], 0], [[90, 1, 255], 0],
  [[100, 1, 255], 0], [[100, 1, 255], 0], [[100, 1, 255], 0], [[100, 1, 200], 0],
  [[100, 1, 100], 100], [[100, 1, 100], 100], [[100, 1, 60], 100], [[100, 1, 60], 100], [[100, 1, 60], 100],
  [null, 100], [null, 255], [null, 255], [null, 255],
].map(([graphic, tone]) => ({ graphic: graphic && { zoom: graphic[0], frame: graphic[1], alpha: graphic[2] / 255 }, white: tone / 255 }));

/** Milliseconds per animation frame (PokeRogue's getFrameMs(3)). */
const FRAME_MS = 50;

/**
 * The Terastallize animation: the crystal graphic bursts over the Pokémon (20 px above its middle) while the Pokémon
 * brightens, then flashes white. The caller puts the Tera look on after it.
 *
 * @param {import('./BattleFieldView.js').default} view
 * @param {Phaser.GameObjects.Image} s the Pokémon's sprite
 */
export async function terastallizeFx(view, s) {
  const scene = view.scene;
  const tl = topLeft(s);
  const cx = tl.x + s.displayWidth / 2;
  const cy = tl.y + s.displayHeight / 2 - 20 * s.scaleY;
  const graphic = scene.textures.exists(EFFECTS.terastallize.key)
    ? scene.add.image(cx, cy, EFFECTS.terastallize.key, 0).setDepth(s.depth + 0.2).setVisible(false)
    : null;
  const white = scene.add.image(s.x, s.y, s.texture.key, s.frame?.name).setOrigin(s.originX, s.originY)
    .setScale(s.scaleX, s.scaleY).setDepth(s.depth + 0.1).setTintFill(0xffffff).setAlpha(0);
  try {
    for (const f of TERASTALLIZE_FRAMES) {
      if (graphic) {
        graphic.setVisible(!!f.graphic);
        if (f.graphic) graphic.setFrame(f.graphic.frame).setScale(s.scaleX * f.graphic.zoom / 100).setAlpha(f.graphic.alpha);
      }
      white.setAlpha(f.white);
      await view.wait(FRAME_MS);
    }
  } finally {
    graphic?.destroy();
    white.destroy();
  }
}

// ─── Tera sparkles ──────────────────────────────────────────────────────────

/** The sparkle animation's key. */
const SPARKLE_ANIM = 'fx-tera-sparkle';

/** Every 400 ms each shown Terastallized sprite may sparkle (PokeRogue's counter tween: 200 ms, yoyo). */
export const SPARKLE_EVERY = 400;

/**
 * One round of sparkles: on each sprite, a random pixel; if it is opaque, a sparkle plays there (13 frames at
 * 18 fps) and is removed after PokeRogue's 1083 ms.
 *
 * @param {Phaser.Scene} scene
 * @param {Phaser.GameObjects.Image[]} sprites the shown Terastallized sprites
 * @param {() => number} [random]
 * @returns {Phaser.GameObjects.Sprite[]} the sparkles added
 */
export function teraSparkle(scene, sprites, random = Math.random) {
  if (!scene.textures.exists(EFFECTS.teraSparkle.key)) return [];
  if (!scene.anims.exists(SPARKLE_ANIM)) {
    scene.anims.create({
      key: SPARKLE_ANIM, frameRate: 18, hideOnComplete: true,
      frames: scene.anims.generateFrameNames(EFFECTS.teraSparkle.key, { start: 0, end: 12 }),
    });
  }
  const out = [];
  for (const s of sprites) {
    const px = Math.floor(random() * s.width);
    const py = Math.floor(random() * s.height);
    if (!scene.textures.getPixelAlpha(px, py, s.texture.key, s.frame?.name)) continue;
    const tl = topLeft(s);
    const sparkle = scene.add.sprite(tl.x + px * s.scaleX, tl.y + py * s.scaleY, EFFECTS.teraSparkle.key, '0')
      .setScale(s.scaleX, s.scaleY).setDepth(s.depth + 0.1);
    sparkle.play(SPARKLE_ANIM);
    scene.time.delayedCall(Math.floor((1000 / 12) * 13), () => sparkle.destroy());
    out.push(sparkle);
  }
  return out;
}
