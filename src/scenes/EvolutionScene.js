import Phaser from 'phaser';
import {
  normalizeEvolutionData, frontSprite, buildSwapSchedule, formAt, EVOLUTION_TEXT,
} from './evolution/sequence.js';
import { ENV_ASSETS_URL } from './assets/envBase.js';
import { assetUrl } from './party/textureLoader.js';
import { playCry, cryAsset } from './audio/cry.js';
import { resolveVolume, VOLUME_KEY } from './audio/volume.js';
import { UI_ACTION_EVENT } from './input/InputController.js';

/** Default scene key; character launches it by this name. */
export const EVOLUTION_SCENE_KEY = 'EvolutionScene';

const UNKNOWN_SPECIES = 0;
const MUSIC_KEY = 'bgm-evolution';
const MORPH_MS = 4800;
const INTRO_AUTO_MS = 1600;
const FONT = 'Gen3';

// ─── Scene ──────────────────────────────────────────────────────────────────

/**
 * Full-screen evolution sequence, launched on top of whatever scene is running:
 *
 * ```js
 * scene.launch('EvolutionScene', { fromSpecies: 1, toSpecies: 2, fromName, toName, shiny, canCancel,
 *   onComplete: didEvolve => { … } });
 * ```
 *
 * Flow: "What? X is evolving!" → white silhouettes swap faster and faster with sparkles
 * (music `bgm/evolution.ogg`) → flash → "Congratulations! …". With `canCancel`, the cancel
 * button during the morph gives "Huh? X stopped evolving!". With `skipAnimation` there is no morph:
 * confirm (or the intro timer) reveals the new form at once, and cancel works during the intro
 * instead. `onComplete(didEvolve)` runs once,
 * after the fade-out, and `game.events` emits `evolution-complete` with `{ didEvolve, fromSpecies, toSpecies }`.
 * The scene only presents; the caller applies the species change.
 *
 * Input: Z / Enter / Space / click / pad A to continue; X / Esc / Backspace / pad B to cancel.
 */
export default class EvolutionScene extends Phaser.Scene {
  constructor(key = EVOLUTION_SCENE_KEY) {
    super({ key });
  }

  /** @param {import('./evolution/sequence.js').EvolutionData} data */
  init(data) {
    this.opts = normalizeEvolutionData(data, ENV_ASSETS_URL);
    this._ownVolume = data?.volume != null;
    this.volume = resolveVolume(data?.volume ?? this.registry.get(VOLUME_KEY));
    this.state = 'loading';
    this.elapsed = 0;
    this.schedule = buildSwapSchedule({ duration: MORPH_MS });
    this.sparkleTimer = 0;
    this.finished = false;
    this.failedTextures = new Set();
  }

  preload() {
    const { basePath, shiny, gender, fromSpecies, toSpecies } = this.opts;
    this.sprites = {
      from: frontSprite(fromSpecies, { shiny, gender, basePath }),
      to: frontSprite(toSpecies, { shiny, gender, basePath }),
      unknown: frontSprite(UNKNOWN_SPECIES, { basePath }),
    };
    for (const { key, url } of Object.values(this.sprites)) {
      if (!this.textures.exists(key)) this.load.image(key, url);
    }
    for (const cry of [cryAsset(fromSpecies), cryAsset(toSpecies)]) {
      if (cry && !this.cache.audio.exists(cry.key)) this.load.audio(cry.key, assetUrl(cry.path, basePath));
    }
    if (this.opts.music && !this.cache.audio.exists(MUSIC_KEY)) {
      this.load.audio(MUSIC_KEY, `${basePath}bgm/evolution.ogg`);
    }
    this.load.on('loaderror', file => this.failedTextures.add(file.key));
  }

  create() {
    this.scene.bringToTop();
    const textureFor = s => (this.textures.exists(s.key) && !this.failedTextures.has(s.key) ? s.key : this.sprites.unknown.key);

    this.backdrop = this.add.rectangle(0, 0, 1, 1, 0x000000, 1).setOrigin(0);
    this.stage = this.add.graphics();
    this.fromImage = this.add.image(0, 0, textureFor(this.sprites.from));
    this.toImage = this.add.image(0, 0, textureFor(this.sprites.to)).setVisible(false);
    this.sparkles = this.add.container(0, 0);

    this.box = this.add.graphics();
    this.text = this.add.text(0, 0, '', { fontFamily: FONT, color: '#303030', fontSize: '28px', lineSpacing: 6 });
    this.prompt = this.add.text(0, 0, '▼', { fontFamily: FONT, color: '#e03030', fontSize: '22px' }).setVisible(false);
    this.tweens.add({ targets: this.prompt, alpha: 0.2, duration: 400, yoyo: true, repeat: -1 });

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', this.onResize, this);
    this.bindInput();
    this.events.once('shutdown', this.cleanup, this);
    if (!this._ownVolume) this.registry.events.on(`changedata-${VOLUME_KEY}`, this.onVolume, this);

    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.say(EVOLUTION_TEXT.start(this.opts), false);
    this.state = 'intro';
    this.cry(this.opts.fromSpecies);
    this.introTimer = this.time.delayedCall(INTRO_AUTO_MS, () => this.beginMorph());
  }

  /** @param {number} _time @param {number} delta */
  update(_time, delta) {
    if (this.state !== 'morph') return;
    this.elapsed += delta;
    const form = formAt(this.elapsed, this.schedule);
    this.fromImage.setVisible(form === 'from');
    this.toImage.setVisible(form === 'to');

    // Sparkles get denser as the swaps speed up.
    this.sparkleTimer -= delta;
    if (this.sparkleTimer <= 0) {
      this.spawnSparkle();
      this.sparkleTimer = Phaser.Math.Linear(220, 40, Math.min(1, this.elapsed / MORPH_MS));
    }
    if (this.elapsed >= MORPH_MS) this.reveal();
  }

  // ─── Flow ─────────────────────────────────────────────────────────────────

  beginMorph() {
    if (this.state !== 'intro') return;
    this.introTimer?.remove();
    if (this.opts.skipAnimation) { this.reveal(); return; }
    this.state = 'morph';
    this.elapsed = 0;
    this.say('', false);
    this.fromImage.setTintFill(0xffffff);
    this.toImage.setTintFill(0xffffff);
    if (this.opts.music && this.cache.audio.exists(MUSIC_KEY)) {
      this.music = this.sound.add(MUSIC_KEY, { loop: true, volume: this.volume.music });
      this.music.play();
    }
  }

  reveal() {
    this.state = 'reveal';
    this.cameras.main.flash(500, 255, 255, 255);
    this.fromImage.setVisible(false);
    this.toImage.setVisible(true).clearTint();
    this.say(EVOLUTION_TEXT.done(this.opts), true);
    this.cry(this.opts.toSpecies);
    this.didEvolve = true;
  }

  cancel() {
    this.state = 'cancelled';
    this.toImage.setVisible(false);
    this.fromImage.setVisible(true).clearTint();
    this.stopMusic();
    this.say(EVOLUTION_TEXT.cancelled(this.opts), true);
    this.cry(this.opts.fromSpecies);
    this.didEvolve = false;
  }

  /** @param {number} species */
  cry(species) {
    playCry(this, species, { volume: this.volume.sfx, basePath: this.opts.basePath });
  }

  exit() {
    if (this.state === 'exit') return;
    this.state = 'exit';
    this.stopMusic();
    this.prompt.setVisible(false);
    this.cameras.main.once('camerafadeoutcomplete', () => this.complete());
    this.cameras.main.fadeOut(300, 0, 0, 0);
  }

  complete() {
    if (this.finished) return;
    this.finished = true;
    const { fromSpecies, toSpecies, onComplete } = this.opts;
    const didEvolve = Boolean(this.didEvolve);
    this.scene.stop();
    this.game.events.emit('evolution-complete', { didEvolve, fromSpecies, toSpecies });
    onComplete(didEvolve);
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  bindInput() {
    const kb = this.input.keyboard;
    for (const k of ['Z', 'ENTER', 'SPACE']) kb?.on(`keydown-${k}`, () => this.onConfirm());
    for (const k of ['X', 'ESC', 'BACKSPACE']) kb?.on(`keydown-${k}`, () => this.onCancel());
    this.input.on('pointerdown', () => this.onConfirm());
    this.input.gamepad?.on('down', (_pad, button) => {
      if (button.index === 0) this.onConfirm();
      else if (button.index === 1) this.onCancel();
    });
    this.game.events.on(UI_ACTION_EVENT, this.onUiAction, this);
  }

  /** An on-screen control's action (InputController's UI_ACTION_EVENT). @param {string} action */
  onUiAction(action) {
    if (action === 'confirm') this.onConfirm();
    else if (action === 'cancel') this.onCancel();
  }

  onConfirm() {
    if (this.state === 'intro') this.beginMorph();
    else if (this.state === 'reveal' || this.state === 'cancelled') this.exit();
  }

  onCancel() {
    if (this.opts.canCancel && (this.state === 'morph' || (this.state === 'intro' && this.opts.skipAnimation))) {
      this.introTimer?.remove();
      this.cancel();
    }
    else if (this.state === 'reveal' || this.state === 'cancelled') this.exit();
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** @param {string} message @param {boolean} waiting show the ▼ prompt */
  say(message, waiting) {
    this.text.setText(message);
    this.prompt.setVisible(waiting);
  }

  spawnSparkle() {
    const r = this.spriteSize * 0.35;
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const dot = this.add.circle(this.center.x, this.center.y, Math.max(3, this.unit * 1.5), 0xffffff, 1);
    this.sparkles.add(dot);
    this.tweens.add({
      targets: dot,
      x: this.center.x + Math.cos(angle) * r * 2.2,
      y: this.center.y + Math.sin(angle) * r * 2.2,
      alpha: 0,
      scale: 0.3,
      duration: 700,
      ease: 'Quad.easeOut',
      onComplete: () => dot.destroy(),
    });
  }

  onResize(size) {
    this.layout(size.width, size.height);
  }

  /** Fit everything to the current canvas size (character runs Scale.RESIZE). */
  layout(width, height) {
    const boxH = Phaser.Math.Clamp(Math.round(height * 0.2), 96, 200);
    const margin = Math.round(Math.min(width, height) * 0.03);
    const stageH = height - boxH - margin * 2;
    this.unit = Math.max(2, Math.floor(Math.min(width, stageH) / 120));
    this.center = { x: width / 2, y: margin + stageH / 2 };

    this.backdrop.setSize(width, height);
    this.stage.clear();
    this.stage.fillGradientStyle(0x182848, 0x182848, 0x386090, 0x386090, 1);
    this.stage.fillRect(0, 0, width, margin + stageH);

    const scale = Math.max(1, Math.floor(stageH / 96));
    this.spriteSize = 96 * scale;
    for (const img of [this.fromImage, this.toImage]) img.setPosition(this.center.x, this.center.y).setScale(scale);

    const boxY = height - boxH - margin;
    this.box.clear();
    this.box.fillStyle(0x283848, 1).fillRoundedRect(margin, boxY, width - margin * 2, boxH, 12);
    this.box.fillStyle(0xf8f8f8, 1).fillRoundedRect(margin + 6, boxY + 6, width - margin * 2 - 12, boxH - 12, 9);
    const fontSize = Phaser.Math.Clamp(Math.round(boxH * 0.24), 18, 40);
    this.text.setFontSize(fontSize).setPosition(margin + 28, boxY + 22).setWordWrapWidth(width - margin * 2 - 80);
    this.prompt.setFontSize(Math.round(fontSize * 0.8)).setPosition(width - margin - 44, boxY + boxH - fontSize - 18);
  }

  /** Change the music volume (0–1); the evolution music follows at once. */
  setVolume(volume) {
    this.volume = resolveVolume(volume, this.volume);
    this.music?.setVolume(this.volume.music);
    return this;
  }

  onVolume(_parent, value) {
    this.setVolume(value);
  }

  stopMusic() {
    if (!this.music) return;
    this.music.stop();
    this.music.destroy();
    this.music = null;
  }

  cleanup() {
    this.game.events.off(UI_ACTION_EVENT, this.onUiAction, this);
    this.registry.events.off(`changedata-${VOLUME_KEY}`, this.onVolume, this);
    this.scale.off('resize', this.onResize, this);
    this.stopMusic();
  }
}
