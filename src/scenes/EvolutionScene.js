import Phaser from 'phaser';
import {
  normalizeEvolutionData, frontSprite, EVOLUTION_TEXT,
} from './evolution/sequence.js';
import EvolutionFrames, { BURST_COLOURS, BURST_SHADES, burstShade } from './evolution/frames.js';
import { ENV_ASSETS_URL } from './assets/envBase.js';
import { assetUrl, keepFirst } from './party/textureLoader.js';
import { playCry, cryAsset } from './audio/cry.js';
import { resolveVolume, VOLUME_KEY } from './audio/volume.js';
import { UI_ACTION_EVENT, L_IS_A_KEY, actionForPadButton } from './input/InputController.js';

/** Default scene key; character launches it by this name. */
export const EVOLUTION_SCENE_KEY = 'EvolutionScene';

const UNKNOWN_SPECIES = 0;
const MUSIC_KEY = 'bgm-evolution';
/** Played before the morph, and once the new form has cried. */
const INTRO_KEY = 'bgm-evolution-intro';
const EVOLVED_KEY = 'bgm-evolved';
const MUSIC = { [MUSIC_KEY]: 'evolution', [INTRO_KEY]: 'evolution-intro', [EVOLVED_KEY]: 'evolved' };
/** The sound each part of the animation starts with (pokefirered's evolution_graphics.c). */
const PART_SOUNDS = { spiral: 'mega_kick', pour: 'bubble_beam', closeIn: 'shiny', spray: 'petal_dance' };
const partSoundKey = name => `evolution-${name}`;
const FRAME_MS = 1000 / 60;
/** The moving background's two layers, and its canvas textures; a sparkle (character's scripts/build-evolution-sprites.py). */
const BURST_KEY = 'evolution-burst';
const BURST_LAYERS = ['outer', 'inner'];
const SPARKLE_KEY = 'evolution-sparkle';
/** The black going from the backdrop at the end. */
const LIGHTS_UP_MS = 300;
const BURST_W = 256;
const BURST_H = 160;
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
 * Flow: "What? X is evolving!" → FireRed's animation (evolution/frames.js: a burst of light, sparkles, the two white
 * shapes growing and shrinking in turns; the jingle `bgm/evolution-intro.ogg` before it and `bgm/evolution.ogg` under it) → flash →
 * "Congratulations! …" and `bgm/evolved.ogg`. With `canCancel`,
 * the cancel button before the new form has won gives "Huh? X stopped evolving!". With `skipAnimation` there is no morph:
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
    this.frames = new EvolutionFrames();
    this.burstPalette = null;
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
      if (this.textures.exists(key)) continue;
      this.load.image(key, url);
      keepFirst(this, key);
    }
    for (const cry of [cryAsset(fromSpecies), cryAsset(toSpecies)]) {
      if (cry && !this.cache.audio.exists(cry.key)) this.load.audio(cry.key, assetUrl(cry.path, basePath));
    }
    const audio = this.opts.music ? Object.entries(MUSIC).map(([key, name]) => [key, `bgm/${name}.ogg`]) : [];
    if (!this.opts.skipAnimation) {
      for (const name of Object.values(PART_SOUNDS)) audio.push([partSoundKey(name), `se/${name}.ogg`]);
    }
    for (const [key, path] of audio) {
      if (!this.cache.audio.exists(key)) this.load.audio(key, assetUrl(path, basePath));
    }
    for (const [key, name] of [[BURST_KEY, 'burst'], [SPARKLE_KEY, 'sparkle']]) {
      if (!this.textures.exists(key)) this.load.image(key, `${basePath}battlescene/evolution/${name}.png`);
    }
    this.load.on('loaderror', file => this.failedTextures.add(file.key));
  }

  create() {
    this.scene.bringToTop();
    const textureFor = s => (this.textures.exists(s.key) && !this.failedTextures.has(s.key) ? s.key : this.sprites.unknown.key);

    this.backdrop = this.add.rectangle(0, 0, 1, 1, 0x000000, 1).setOrigin(0);
    this.stage = this.add.graphics();
    this.dark = this.add.rectangle(0, 0, 1, 1, 0x000000, 1).setOrigin(0).setAlpha(0);
    this.burst = this.createBurst();
    this.sparklesBehind = this.add.container(0, 0);
    this.fromImage = this.add.image(0, 0, textureFor(this.sprites.from));
    this.toImage = this.add.image(0, 0, textureFor(this.sprites.to)).setVisible(false);
    /** The old Pokémon all white, over it as it turns white. */
    this.fromWhite = this.add.image(0, 0, textureFor(this.sprites.from)).setTintFill(0xffffff).setVisible(false);
    this.sparklesFront = this.add.container(0, 0);
    this.flash = this.add.rectangle(0, 0, 1, 1, 0xffffff, 1).setOrigin(0).setAlpha(0);
    /** The black round the text box, over what of the burst runs past the stage. */
    this.mat = this.add.rectangle(0, 0, 1, 1, 0x000000, 1).setOrigin(0);

    this.box = this.add.graphics();
    this.text = this.add.text(0, 0, '', { fontFamily: FONT, color: '#303030', fontSize: '28px', lineSpacing: 6 });
    this.prompt = this.add.text(0, 0, '▼', { fontFamily: FONT, color: '#e03030', fontSize: '22px' }).setVisible(false);
    this.tweens.add({ targets: this.prompt, alpha: 0.2, duration: 400, yoyo: true, repeat: -1 });

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', this.onResize, this);
    this.bindInput();
    this.events.once('shutdown', this.cleanup, this);
    if (!this._ownVolume) this.registry.events.on(`changedata-${VOLUME_KEY}`, this.onVolume, this);

    this.hideCovered();
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.say(EVOLUTION_TEXT.start(this.opts), false);
    this.state = 'intro';
    this.cry(this.opts.fromSpecies);
    this.introTimer = this.time.delayedCall(INTRO_AUTO_MS, () => this.beginMorph());
  }

  /** @param {number} _time @param {number} delta */
  update(_time, delta) {
    if (this.state !== 'morph') return;
    if (this.jingleLeft > 0) {
      this.jingleLeft -= delta;
      if (this.jingleLeft > 0) return;
      this.playMusic(MUSIC_KEY, true);
    }
    this.elapsed += delta;
    while (this.elapsed >= FRAME_MS && !this.frames.done) {
      this.elapsed -= FRAME_MS;
      const { part } = this.frames;
      this.frames.step();
      if (this.frames.part !== part) this.playPartSound(this.frames.part);
    }
    if (this.frames.done) this.reveal();
    else this.drawFrame();
  }

  // ─── Flow ─────────────────────────────────────────────────────────────────

  beginMorph() {
    if (this.state !== 'intro') return;
    this.introTimer?.remove();
    if (this.opts.skipAnimation) { this.reveal(); return; }
    this.state = 'morph';
    this.elapsed = 0;
    // The jingle first: the animation waits for it.
    this.jingleLeft = (this.playMusic(INTRO_KEY)?.duration ?? 0) * 1000;
    if (!this.jingleLeft) this.playMusic(MUSIC_KEY, true);
  }

  /** Play one of the MUSIC tracks in place of the last. @returns {Phaser.Sound.BaseSound|null} null without music */
  playMusic(key, loop = false) {
    this.stopMusic();
    if (!this.opts.music || !this.cache.audio.exists(key)) return null;
    this.music = this.sound.add(key, { loop, volume: this.volume.music });
    this.music.play();
    return this.music;
  }

  /** @param {string} part of the animation, as it starts */
  playPartSound(part) {
    const key = partSoundKey(PART_SOUNDS[part]);
    if (PART_SOUNDS[part] && this.volume.sfx > 0 && this.cache.audio.exists(key)) this.sound.play(key, { volume: this.volume.sfx });
  }

  reveal() {
    this.state = 'reveal';
    if (this.opts.skipAnimation) this.cameras.main.flash(500, 255, 255, 255);
    this.stopMusic();
    this.showOnly(this.toImage);
    this.say(EVOLUTION_TEXT.done(this.opts), true);
    this.didEvolve = true;
    const fanfare = () => { if (this.state === 'reveal') this.playMusic(EVOLVED_KEY); };
    if (!this.cry(this.opts.toSpecies, ms => this.time.delayedCall(ms, fanfare))) fanfare();
  }

  cancel() {
    this.state = 'cancelled';
    this.stopMusic();
    const { white } = this.frames;
    this.showOnly(this.fromImage);
    this.fromWhite.setVisible(white > 0).setAlpha(white).setScale(this.pixel);
    this.tweens.add({ targets: this.fromWhite, alpha: 0, duration: LIGHTS_UP_MS });
    this.say(EVOLUTION_TEXT.cancelled(this.opts), true);
    this.cry(this.opts.fromSpecies);
    this.didEvolve = false;
  }

  /** @param {number} species @param {(ms: number) => void} [onStart] given how long it lasts @returns {boolean} whether it has a cry */
  cry(species, onStart) {
    return playCry(this, species, { volume: this.volume.sfx, basePath: this.opts.basePath, onStart });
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
      this.onUiAction(actionForPadButton(button.index, { lIsA: !!this.game.registry?.get(L_IS_A_KEY) }));
    });
    this.game.events.on(UI_ACTION_EVENT, this.onUiAction, this);
  }

  /** An on-screen control's action (InputController's UI_ACTION_EVENT). @param {string|null} action */
  onUiAction(action) {
    if (action === 'confirm') this.onConfirm();
    else if (action === 'cancel') this.onCancel();
  }

  onConfirm() {
    if (this.state === 'intro') this.beginMorph();
    else if (this.state === 'reveal' || this.state === 'cancelled') this.exit();
  }

  onCancel() {
    if (this.opts.canCancel && ((this.state === 'morph' && this.frames.canStop) || (this.state === 'intro' && this.opts.skipAnimation))) {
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

  /** The burst's two layers, or null with no picture of it. The inner one lets half of the outer through. */
  createBurst() {
    if (!this.textures.exists(BURST_KEY)) return null;
    const source = this.textures.get(BURST_KEY).getSourceImage();
    const canvas = document.createElement('canvas');
    canvas.width = BURST_W;
    canvas.height = BURST_H;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0);
    this.burstColours = ctx.getImageData(0, 0, BURST_W, BURST_H).data;
    return BURST_LAYERS.map((layer) => {
      const key = `${BURST_KEY}-${layer}`;
      const texture = this.textures.exists(key) ? this.textures.get(key) : this.textures.createCanvas(key, BURST_W, BURST_H);
      return { layer, texture, image: this.add.image(0, 0, key).setAlpha(layer === 'inner' ? 0.5 : 1).setVisible(false) };
    });
  }

  /** Colour the burst's layers with a palette. */
  paintBurst(palette) {
    if (palette === this.burstPalette) return;
    this.burstPalette = palette;
    const shades = Array.from({ length: 16 }, (_, c) => (c > BURST_COLOURS ? BURST_SHADES[0] : BURST_SHADES[burstShade(palette, c)]));
    for (const { layer, texture } of this.burst) {
      const pixels = texture.context.createImageData(BURST_W, BURST_H);
      const channel = layer === 'inner' ? 0 : 1;
      for (let i = 0; i < pixels.data.length; i += 4) {
        const colour = this.burstColours[i + channel] / 17;
        if (!colour) continue; // see-through
        [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]] = shades[colour];
        pixels.data[i + 3] = 255;
      }
      texture.context.putImageData(pixels, 0, 0);
      texture.refresh();
    }
  }

  /** The screen as `this.frames` has it. */
  drawFrame() {
    const { dark, white, flash, scale, sparkles, burst, part } = this.frames;
    this.dark.setAlpha(dark);
    this.flash.setAlpha(flash > 0 && part === 'spray' ? flash : 0);

    const { x, y } = this.center;
    this.fromImage.setVisible(scale.from > 0 && white < 1).setScale(this.pixel * scale.from);
    this.fromWhite.setVisible(scale.from > 0 && white > 0).setAlpha(white).setScale(this.pixel * scale.from);
    this.toImage.setVisible(scale.to > 0).setScale(this.pixel * scale.to);
    if (white > 0) this.toImage.setTintFill(0xffffff);
    else this.toImage.clearTint();

    for (const { layer, image } of this.burst ?? []) {
      image.setVisible(!!burst);
      if (!burst) continue;
      this.paintBurst(burst.palette);
      image.setPosition(x + burst[layer].x * this.burstPixel, y + burst[layer].y * this.burstPixel).setScale(this.burstPixel);
    }

    this.clearSparkles();
    if (!this.textures.exists(SPARKLE_KEY)) return;
    for (const s of sparkles) {
      const image = this.add.image(x + s.x * this.pixel, y + s.y * this.pixel, SPARKLE_KEY).setScale(this.pixel * s.scale);
      (s.behind ? this.sparklesBehind : this.sparklesFront).add(image);
    }
  }

  clearSparkles() {
    this.sparklesBehind.removeAll(true);
    this.sparklesFront.removeAll(true);
  }

  /** The animation is over or stopped: one Pokémon as it is, as the lights come back. */
  showOnly(shown) {
    this.clearSparkles();
    for (const { image } of this.burst ?? []) image.setVisible(false);
    this.tweens.add({ targets: this.dark, alpha: 0, duration: LIGHTS_UP_MS });
    this.flash.setAlpha(0);
    this.fromWhite.setVisible(false);
    for (const image of [this.fromImage, this.toImage]) image.setVisible(image === shown).clearTint().setScale(this.pixel);
  }

  onResize(size) {
    this.layout(size.width, size.height);
  }

  /** Fit everything to the current canvas size (character runs Scale.RESIZE). */
  layout(width, height) {
    const boxH = Phaser.Math.Clamp(Math.round(height * 0.2), 96, 200);
    const margin = Math.round(Math.min(width, height) * 0.03);
    const stageH = height - boxH - margin * 2;
    this.center = { x: width / 2, y: margin + stageH / 2 };

    this.backdrop.setSize(width, height);
    this.stage.clear();
    this.stage.fillGradientStyle(0x182848, 0x182848, 0x386090, 0x386090, 1);
    this.stage.fillRect(0, 0, width, margin + stageH);

    const scale = Math.max(1, Math.floor(stageH / 96));
    this.pixel = scale;
    for (const img of [this.fromImage, this.toImage, this.fromWhite]) img.setPosition(this.center.x, this.center.y).setScale(scale);
    for (const cover of [this.dark, this.flash]) cover.setSize(width, margin + stageH);
    this.mat.setPosition(0, margin + stageH).setSize(width, height - margin - stageH);
    /** A pixel of the burst: big enough for it to fill the stage. */
    this.burstPixel = Math.max(scale, width / BURST_W, (stageH + margin * 2) / BURST_H);
    if (this.state === 'morph') this.drawFrame();

    const boxY = height - boxH - margin;
    this.box.clear();
    this.box.fillStyle(0x283848, 1).fillRoundedRect(margin, boxY, width - margin * 2, boxH, 12);
    this.box.fillStyle(0xf8f8f8, 1).fillRoundedRect(margin + 6, boxY + 6, width - margin * 2 - 12, boxH - 12, 9);
    const fontSize = Phaser.Math.Clamp(Math.round(boxH * 0.24), 18, 40);
    this.text.setFontSize(fontSize).setPosition(margin + 28, boxY + 22).setWordWrapWidth(width - margin * 2 - 80);
    this.prompt.setFontSize(Math.round(fontSize * 0.8)).setPosition(width - margin - 44, boxY + boxH - fontSize - 18);
  }

  /** This scene fills the screen: what is under it goes on, but isn't drawn (a map is most of a slow computer's work). */
  hideCovered() {
    this.covered = this.game.scene.getScenes(true).filter(s => s !== this && s.sys.isVisible());
    for (const { sys } of this.covered) sys.setVisible(false);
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
    for (const { sys } of this.covered) sys.setVisible(true);
    this.game.events.off(UI_ACTION_EVENT, this.onUiAction, this);
    this.registry.events.off(`changedata-${VOLUME_KEY}`, this.onVolume, this);
    this.scale.off('resize', this.onResize, this);
    this.stopMusic();
  }
}
