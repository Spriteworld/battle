import Phaser from 'phaser';
import { WEATHER_FX, FX_TEXTURES, weatherEmitter } from './fieldFx.js';
import { weatherChip } from './indicators.js';
import Pill from './Pill.js';

/**
 * Make the field effects' particle textures (`FX_TEXTURES`) once per game.
 *
 * @param {Phaser.Scene} scene
 */
export function ensureFxTextures(scene) {
  for (const [key, t] of Object.entries(FX_TEXTURES)) {
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({}, false);
    for (const [method, ...args] of t.draw) g[method](...args);
    g.generateTexture(key, t.width, t.height);
    g.destroy();
  }
}

/**
 * The weather on the battle screen: a tint over the field (depth 40), its particles (rain, sand, snow, hail, sun
 * glints, fog, wind; depth 41) and a chip at the top right with its name and turns left (hover for the tooltip).
 * The particles are masked to the logical screen, so none show in the bands around it on a canvas of another shape.
 * `set` is cheap when nothing changed, so the scene can call it after every event.
 *
 * ```js
 * const weather = new WeatherView(scene, layout, { theme, tooltip });
 * weather.set('RAIN', 5);
 * ```
 */
export default class WeatherView {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} layout a `battleLayout`
   * @param {{theme: object, tooltip?: import('../ui/Tooltip.js').default|null}} opts
   */
  constructor(scene, layout, { theme, tooltip = null }) {
    this.scene = scene;
    this.layout = layout;
    this.weather = null;
    this.turns = null;
    ensureFxTextures(scene);
    this.tint = scene.add.rectangle(0, 0, layout.full.width, layout.full.height, 0xffffff, 0).setOrigin(0, 0).setDepth(40);
    this.emitter = null;
    this.maskShape = scene.make.graphics({}, false);
    this.mask = this.maskShape.createGeometryMask();
    this._shapeMask();
    this.chip = new Pill(scene, { theme, tooltip }).setDepth(50).setVisible(false);
    scene.add.existing(this.chip);
  }

  /**
   * Show a weather (a data WEATHER key, or null for none) and its turns left (null: no count).
   *
   * @param {string|null} weather
   * @param {number|null} [turns]
   */
  set(weather, turns = null) {
    const w = weather && weather !== 'NONE' ? weather : null;
    if (w !== this.weather) {
      this.weather = w;
      const tint = WEATHER_FX[w]?.tint;
      this.tint.setFillStyle(tint?.color ?? 0xffffff, tint?.alpha ?? 0);
      this._emit();
    }
    this.turns = turns ?? null;
    const chip = weatherChip(w, this.turns);
    this.chip.setVisible(!!chip);
    if (chip) this.chip.set(chip);
    this._placeChip();
    return this;
  }

  /** Follow a new layout (another FOV): the tint covers the screen, the particles span it, the chip moves. */
  setLayout(layout) {
    this.layout = layout;
    this.tint.setSize(layout.full.width, layout.full.height);
    this._shapeMask();
    this._emit();
    this._placeChip();
    return this;
  }

  setTheme(theme) {
    this.chip.setTheme(theme);
    this._placeChip();
    return this;
  }

  destroy() {
    this.tint.destroy();
    this.emitter?.destroy();
    this.mask.destroy();
    this.maskShape.destroy();
    this.chip.destroy();
  }

  _emit() {
    this.emitter?.destroy();
    this.emitter = null;
    const config = weatherEmitter(this.weather, this.layout.full, { blendAdd: Phaser.BlendModes.ADD });
    if (!config) return;
    const key = WEATHER_FX[this.weather].particles.texture;
    if (!this.scene.textures.exists(key) || !this.scene.add.particles) return;
    this.emitter = this.scene.add.particles(0, 0, key, config).setDepth(41).setMask(this.mask);
  }

  /** The mask covers the logical screen (it scales with the camera, as the particles do). */
  _shapeMask() {
    const { x, y, width, height } = this.layout.full;
    this.maskShape.clear().fillStyle(0xffffff, 1).fillRect(x, y, width, height);
  }

  _placeChip() {
    const at = this.layout.weather;
    this.chip.setPosition(at.x - this.chip.pillWidth, at.y);
  }
}
