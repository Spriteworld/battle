import { arenaTextures, pokemonSprite, ballSprite, SAFARI_ITEMS, GHOST_SPRITE, substituteSprite } from './assets.js';
import BallThrow from './ballThrow.js';
import { footOrigin } from './spriteFeet.js';
import { statChangeFx, terastallizeFx, teraSparkle, SPARKLE_EVERY } from './pokerogueFx.js';
import { applyTeraLook, isWebGL } from './teraPipeline.js';
import { playMoveAnim } from './moveAnimPlayer.js';

/** How solid a Pokémon looks behind its Substitute. */
const BEHIND_DOLL = 0.3;
/** How far back from its spot it stands there, in sprite pixels. */
const STEP_BACK = 18;
/** A Substitute's drop, in sprite pixels: from how high, and how high it bounces. */
const DOLL_DROP = { from: 110, bounce: 10 };
/** The form change's mosaic (pokeemerald AnimTask_TransformMon): its biggest block, and the time to get there. */
const MOSAIC = { size: 14, ms: 750 };

/**
 * The player's throw by how many frames their back sprite has, as [frame, 60ths of a second] (pokefirered
 * sAnim_RedLeafBackPic / the Ruby & Sapphire ones): the wind-up, then from the frame that lets go.
 */
const THROW_POSES = {
  5: { idle: 0, windUp: [[1, 20], [2, 6]], release: [[3, 6], [4, 24]] },
  4: { idle: 3, windUp: [[0, 24], [1, 9]], release: [[2, 24], [0, 9]] },
};
/** Where a throw leaves the player's hand, from the sprite's bottom centre. */
const HAND = { x: 26, y: -40 };

/** How far to the right of their Pokémon a trainer stands, at arena scale 1. */
const TRAINER_ASIDE = 56;

/** Stars in the shiny sparkle. */
const SPARKLE_COUNT = 8;

/**
 * The arena and the battlers on it: background, the two bases, one sprite per battlerIndex, the thrown
 * ball, and the short animations the event steps call for (send-out, recall, faint, hit blink, attack
 * lunge, stat change, Terastallize, catch). Every animation returns a Promise; `speed` scales them all.
 */
export default class BattleFieldView {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').BattleLayout} layout
   * @param {{background?: string, speed?: number, playSound?: (key: string) => void}} [opts] `playSound` plays one of
   *   assets.js `SOUND_FILES`
   */
  constructor(scene, layout, { background = 'field', speed = 1, playSound = () => {} } = {}) {
    this.scene = scene;
    this.layout = layout;
    this.speed = speed;
    this.playSound = playSound;
    const tex = arenaTextures(background);
    const bg = layout.arena.background;
    this.bg = scene.add.image(bg.x, bg.y, tex.bg.key).setScale(bg.scale).setDepth(0);
    this.bases = [layout.arena.player, layout.arena.enemy].map(spot => scene.add.image(spot.x, spot.y, tex.base.key)
      .setScale(layout.arena.scale * spot.scaleX, layout.arena.scale).setDepth(1));
    /** @type {Record<number, Phaser.GameObjects.Image>} */
    this.sprites = {};
    /** @type {Map<string, number>} texture key → origin y at the feet */
    this._feet = new Map();
    /** The ball being thrown, or lying caught (BallThrow). */
    this._throw = null;
    this._blink = null;
    /** The enemy trainer's sprite (showTrainer), or null. */
    this.trainer = null;
    /** The player's back sprite in a Safari Zone battle (showPlayer), or null. */
    this.player = null;
    /** The Tera sparkle timer, started by the first Terastallized sprite. */
    this._sparkles = null;
  }

  /**
   * Move everything to a new layout (another FOV) at once: background, bases, each sprite (by the slot it
   * stands in) and a caught ball. Call it between animations; a running tween would finish at the old spot.
   *
   * @param {import('./layout.js').BattleLayout} layout
   */
  setLayout(layout) {
    this.layout = layout;
    const bg = layout.arena.background;
    this.bg.setPosition(bg.x, bg.y).setScale(bg.scale);
    [layout.arena.player, layout.arena.enemy].forEach((spot, i) => {
      this.bases[i].setPosition(spot.x, spot.y).setScale(layout.arena.scale * spot.scaleX, layout.arena.scale);
    });
    for (const [bi, s] of Object.entries(this.sprites)) {
      const spot = layout.battlers[bi];
      if (!spot) continue;
      const wasAt = s.getData('spot');
      s.setData('spot', spot).setPosition(this._homeX(s), spot.y).setDepth(spot.depth);
      s.getData('doll')?.setData('spot', spot).setPosition(spot.x, spot.y).setDepth(spot.depth + 0.1).setScale(spot.scale);
      // Keep a shrunk (recalled, caught) sprite at its scale; a shown one takes the new spot's.
      if (!wasAt || s.scale === wasAt.scale) s.setScale(spot.scale);
    }
    if (this.trainer) {
      const at = this._trainerSpot();
      this.trainer.setY(at.y).setScale(at.scale);
      if (this.trainer.visible) this.trainer.setX(at.x);
    }
    if (this.player) {
      const at = this._playerSpot();
      this.player.setPosition(at.x, at.y);
    }
    this._throw?.place();
  }

  /** Milliseconds scaled by `speed`. */
  ms(n) {
    return Math.max(1, Math.round(n / this.speed));
  }

  tween(config) {
    return new Promise((resolve) => {
      this.scene.tweens.add({ ...config, duration: this.ms(config.duration ?? 200), onComplete: () => resolve() });
    });
  }

  wait(n) {
    return new Promise(resolve => this.scene.time.delayedCall(this.ms(n), resolve));
  }

  // ─── Sprites ──────────────────────────────────────────────────────────────

  /**
   * The sprite texture for a battler view (back for the player's side). A shiny with no shiny sprite shows the plain
   * one, and a Pokémon with no back sprite (the Gen 9 ones) shows its front. A forme's and a female's own sprites come first.
   */
  textureFor(b) {
    if (b.ghost && this.scene.textures.exists(GHOST_SPRITE.key)) return GHOST_SPRITE.key;
    const shiny = !!b.shiny;
    const faces = b.side === 0 ? [true, false] : [false];
    for (const forme of b.forme ? [b.forme, null] : [null]) {
      for (const back of faces) {
        for (const s of shiny ? [true, false] : [false]) {
          for (const gender of [b.gender, null]) {
            const key = pokemonSprite(b.species, { back, shiny: s, gender, forme }).key;
            if (this.scene.textures.exists(key)) return key;
          }
        }
      }
    }
    return '__MISSING';
  }

  /** The origin y that puts a texture's feet on its spot (measured once per texture). */
  feetOf(key) {
    if (!this._feet.has(key)) {
      let origin = 1;
      try {
        const img = this.scene.textures.get(key).getSourceImage();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        origin = footOrigin(ctx.getImageData(0, 0, img.width, img.height).data, img.width, img.height);
      } catch {
        origin = 1; // no canvas (tests) or an unreadable image: the bottom edge
      }
      this._feet.set(key, origin);
    }
    return this._feet.get(key);
  }

  /** Set a sprite's texture, anchored at its feet. */
  _texture(s, key) {
    return s.setTexture(key).setOrigin(0.5, this.feetOf(key));
  }

  /** Create or re-texture the sprite for a battler, hidden, at its spot. */
  place(b) {
    const spot = this.layout.battlers[b.battlerIndex];
    let s = this.sprites[b.battlerIndex];
    if (!s) {
      s = this.scene.add.image(spot.x, spot.y, this.textureFor(b));
      this.sprites[b.battlerIndex] = s;
    }
    this._dropDoll(s);
    this._texture(s, this.textureFor(b));
    s.setPosition(spot.x, spot.y).setScale(spot.scale).setDepth(spot.depth).setAlpha(1).clearTint().setVisible(false);
    s.setData('spot', spot);
    this.setTera(b.battlerIndex, b.teraType ?? null);
    return s;
  }

  /** Swap a battler's sprite at once (`changeForm` shows the change). */
  setSprite(b) {
    const s = this.sprites[b.battlerIndex];
    if (s) this._texture(s, this.textureFor(b));
  }

  /**
   * Transform or a form change, as the games show it: the Pokémon breaks up into bigger and bigger blocks, and comes
   * back together as its new self. Without WebGL it fades out and in. One out of sight just changes.
   */
  async changeForm(b) {
    const s = this.sprites[b.battlerIndex];
    if (!s?.visible || s.texture.key === this.textureFor(b)) return this.setSprite(b);
    const mosaic = isWebGL(this.scene) ? s.preFX?.addPixelate(0) : null;
    const [target, away, back] = mosaic
      ? [mosaic, { amount: MOSAIC.size, duration: MOSAIC.ms }, { amount: 0, duration: MOSAIC.ms }]
      : [s, { alpha: 0, duration: 250 }, { alpha: this._alphaOf(s), duration: 250 }];
    try {
      await this.tween({ targets: target, ...away });
      this.setSprite(b);
      await this.tween({ targets: target, ...back });
    } finally {
      if (mosaic) s.preFX.remove(mosaic);
    }
    return undefined;
  }

  /**
   * Bring a battler onto the field: out of a ball (`ballId`, the one it was caught in; a flash and a grow) or, for a wild Pokémon, sliding in.
   * A shiny Pokémon sparkles once it is in place (pokeemerald / pokecrystal's shiny animation; the engine only
   * marks a Pokémon shiny from Gen 2).
   */
  async sendOut(b, { ball = true, ballId } = {}) {
    const s = this.place(b);
    const spot = s.getData('spot');
    s.setVisible(true);
    if (!ball) {
      s.x = spot.x + (b.side === 1 ? -this.layout.full.width : this.layout.full.width) / 2;
      await this.tween({ targets: s, x: spot.x, duration: 600, ease: 'Sine.easeOut' });
      if (b.shiny) await this.shinySparkle(b.battlerIndex);
      return;
    }
    const { key: own, fallback } = ballSprite(ballId);
    const key = this.scene.textures.exists(own) ? own : fallback;
    const pop = this.scene.add.image(spot.x, spot.y - 24 * spot.scale, key).setScale(0.4).setDepth(spot.depth + 1);
    s.setScale(0).setTint(0xffffff).setTintFill?.(0xffffff);
    await this.wait(120);
    pop.destroy();
    await this.tween({ targets: s, scale: spot.scale, duration: 250, ease: 'Back.easeOut' });
    s.clearTint();
    if (b.shiny) await this.shinySparkle(b.battlerIndex);
  }

  /** The shiny sparkle: small white stars burst out from the middle of the sprite and fade. */
  async shinySparkle(battlerIndex) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    const spot = s.getData('spot');
    const cx = s.x;
    const cy = s.y - (s.displayHeight || 64 * spot.scale) / 2;
    const r = 28 * spot.scale;
    const size = Math.max(3, 4 * spot.scale);
    const jobs = [];
    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const angle = (i / SPARKLE_COUNT) * Math.PI * 2;
      const star = this.scene.add.rectangle(cx, cy, size, size, 0xffffff, 1).setDepth(spot.depth + 1);
      star.setAngle?.(45);
      jobs.push(this.tween({
        targets: star, x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, alpha: 0,
        duration: 500, delay: (i % 2) * 120, ease: 'Quad.easeOut',
      }).then(() => star.destroy()));
    }
    await Promise.all(jobs);
  }

  /** Back into the ball. */
  async recall(battlerIndex) {
    const s = this.sprites[battlerIndex];
    this._dropDoll(s);
    if (!s?.visible) return;
    s.setTintFill?.(0xf87878);
    await this.tween({ targets: s, scale: 0, duration: 250, ease: 'Sine.easeIn' });
    s.setVisible(false).clearTint();
  }

  /** Drop out of view. */
  async faint(battlerIndex) {
    const s = this.sprites[battlerIndex];
    this._dropDoll(s);
    if (!s?.visible) return;
    const spot = s.getData('spot');
    await this.tween({ targets: s, y: spot.y + 40, alpha: 0, duration: 350, ease: 'Sine.easeIn' });
    s.setVisible(false).setAlpha(1).setY(spot.y);
  }

  /** A wild Pokémon runs off. */
  async flee(battlerIndex) {
    const s = this.sprites[battlerIndex];
    this._dropDoll(s);
    if (!s?.visible) return;
    await this.tween({ targets: s, x: this.layout.full.width + 60, duration: 400, ease: 'Sine.easeIn' });
    s.setVisible(false);
  }

  /** The battler at `from` moves to `battlerIndex` (triples Shift); the one there (if any) moves back. */
  async shift(battlerIndex, from) {
    const moving = this.sprites[from];
    const other = this.sprites[battlerIndex];
    const to = this.layout.battlers[battlerIndex];
    const back = this.layout.battlers[from];
    this.sprites[battlerIndex] = moving;
    if (other) this.sprites[from] = other;
    else delete this.sprites[from];
    const jobs = [];
    for (const [s, spot] of [[moving, to], [other, back]]) {
      if (!s) continue;
      s.setData('spot', spot).setDepth(spot.depth);
      jobs.push(this.tween({ targets: s, x: this._homeX(s), y: spot.y, scale: spot.scale, duration: 300 }));
      const doll = s.getData('doll');
      if (!doll) continue;
      doll.setData('spot', spot).setDepth(spot.depth + 0.1);
      jobs.push(this.tween({ targets: doll, x: spot.x, y: spot.y, scale: spot.scale, duration: 300 }));
    }
    await Promise.all(jobs);
  }

  /** The attacker lunges toward its target. */
  async lunge(battlerIndex) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    const spot = s.getData('spot');
    const dx = spot.side === 0 ? 8 : -8;
    const x = this._homeX(s);
    await this.tween({ targets: s, x: x + dx, duration: 90, yoyo: true, ease: 'Sine.easeOut' });
    s.x = x;
  }

  /**
   * Play a move's animation (moveAnimPlayer.js).
   *
   * @param {object[]} anims the animation file
   * @param {object} opts see `playMoveAnim`
   */
  moveAnim(anims, opts) {
    return playMoveAnim(this, anims, opts);
  }

  /** Take a battler out of sight (up in the air, underground) or bring it back. */
  setAway(battlerIndex, away) {
    this.sprites[battlerIndex]?.setVisible(!away).setData('away', !!away);
    this.dollOf(battlerIndex)?.setVisible(!away);
  }

  /** The target blinks as it's hit; with `substitute`, its doll does. */
  async hit(battlerIndex, { substitute = false } = {}) {
    const s = (substitute && this.dollOf(battlerIndex)) || this.sprites[battlerIndex];
    if (!s?.visible) return;
    await this.tween({ targets: s, alpha: 0, duration: 60, yoyo: true, repeat: 2 });
    s.setAlpha(this._alphaOf(s));
  }

  /**
   * A stat change: PokeRogue's pattern scrolling over the Pokémon, red and up for a rise, blue and down for a drop.
   * Without WebGL it flashes instead (blue up, red down).
   */
  async statChange(battlerIndex, up) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    if (!(await statChangeFx(this, s, up))) await this.flash(battlerIndex, up ? 0x6890f0 : 0xf06850);
  }

  /** Terastallize: PokeRogue's animation, then the Tera look for `teraType`. */
  async terastallize(battlerIndex, teraType) {
    const s = this.sprites[battlerIndex];
    if (!s) return;
    if (s.visible) await terastallizeFx(this, s);
    this.setTera(battlerIndex, teraType);
  }

  /**
   * Put the Tera look (PokeRogue's Tera shader, WebGL only, and its sparkles) on a battler's sprite for `teraType`, or
   * take it off (null). `place` calls it, so it follows the battler that comes out.
   */
  setTera(battlerIndex, teraType) {
    const s = this.sprites[battlerIndex];
    if (!s) return;
    s.setData('teraType', teraType || null);
    applyTeraLook(s, teraType || null);
    if (teraType && !this._sparkles) {
      this._sparkles = this.scene.time.addEvent({ delay: SPARKLE_EVERY, loop: true, callback: () => this._sparkle() });
    }
  }

  /** One round of Tera sparkles on the shown Terastallized sprites. */
  _sparkle() {
    const tera = Object.values(this.sprites).filter(s => s.getData('teraType'));
    if (!tera.length) {
      this._sparkles?.remove?.();
      this._sparkles = null;
      return;
    }
    const shown = tera.filter(s => s.visible && s.alpha > 0);
    if (shown.length) teraSparkle(this.scene, shown);
  }

  /** The SILPH SCOPE shows what a ghost is: it whites out and fades into the Pokémon (pokefirered General_SilphScoped). */
  async unveil(b) {
    const s = this.sprites[b.battlerIndex];
    if (!s?.visible) return this.setSprite(b);
    s.setTintFill?.(0xffffff);
    await this.tween({ targets: s, alpha: 0, duration: 500 });
    this.setSprite(b);
    await this.tween({ targets: s, alpha: this._alphaOf(s), duration: 500 });
    s.clearTint();
    if (b.shiny) await this.shinySparkle(b.battlerIndex);
    return undefined;
  }

  /** A coloured flash (status; stat changes without WebGL). */
  async flash(battlerIndex, color) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    s.setTint(color);
    await this.wait(220);
    s.clearTint();
  }

  // ─── Substitute ───────────────────────────────────────────────────────────

  /** A battler's Substitute doll, or null. */
  dollOf(battlerIndex) {
    return this.sprites[battlerIndex]?.getData('doll') ?? null;
  }

  /** How solid a sprite (a Pokémon or a doll) looks at rest: faint behind a Substitute. */
  _alphaOf(s) {
    return this._isBehind(s) ? BEHIND_DOLL : 1;
  }

  /** Where a battler stands: on its spot, or a little back from it behind its Substitute. */
  _homeX(s) {
    const spot = s.getData('spot');
    return this._isBehind(s) ? spot.x + (spot.side === 0 ? -1 : 1) * STEP_BACK * spot.scale : spot.x;
  }

  /** Behind its Substitute, and not out in front of it to attack. */
  _isBehind(s) {
    return !!s.getData('doll') && !s.getData('attacking');
  }

  /** Take a sprite's doll away at once; the Pokémon is solid again. */
  _dropDoll(s) {
    const doll = s?.getData('doll');
    if (!doll) return;
    doll.destroy();
    s.setData('doll', null).setData('attacking', false).setAlpha(1);
  }

  /**
   * Play a battler's attack. One behind a Substitute comes out for it: the doll fades away and the Pokémon steps up,
   * solid; after the attack the doll is back and the Pokémon behind it again.
   *
   * @template T
   * @param {number} battlerIndex
   * @param {() => Promise<T>} attack
   * @returns {Promise<T>}
   */
  async attackWith(battlerIndex, attack) {
    const s = this.sprites[battlerIndex];
    const doll = s?.visible ? s.getData('doll') : null;
    if (!doll) return attack();
    const swap = async (attacking) => {
      s.setData('attacking', attacking);
      await Promise.all([
        this.tween({ targets: doll, alpha: attacking ? 0 : 1, duration: 200 }),
        this.tween({ targets: s, x: this._homeX(s), alpha: this._alphaOf(s), duration: 200, ease: 'Sine.easeOut' }),
      ]);
    };
    await swap(true);
    try {
      return await attack();
    } finally {
      if (s.getData('doll') === doll) {
        doll.setVisible(s.visible); // gone up in the air or underground
        await swap(false);
      }
    }
  }

  /**
   * Substitute: the doll drops in right in front of the battler, which steps back a little and turns faint; when it is gone
   * (`on` false) it whites out and fades, and the Pokémon steps up, solid again. The doll belongs to the sprite, so it goes
   * wherever the Pokémon does, and with it when it leaves.
   *
   * @param {number} battlerIndex
   * @param {boolean} on
   * @param {{landed?: boolean}} [opts] `landed`: the move's animation has just dropped it in; it is only put there
   */
  async substitute(battlerIndex, on, { landed = false } = {}) {
    const s = this.sprites[battlerIndex];
    if (!s || !!s.getData('doll') === !!on) return;
    const spot = s.getData('spot');
    if (!on) {
      const doll = s.getData('doll');
      doll.setTintFill?.(0xffffff);
      await Promise.all([
        this.tween({ targets: doll, alpha: 0, duration: 300 }),
        this.tween({ targets: s, x: spot.x, alpha: 1, duration: 300 }),
      ]);
      this._dropDoll(s);
      return;
    }
    const { key } = substituteSprite(spot.side === 0);
    if (!this.scene.textures.exists(key)) return;
    const doll = this._texture(this.scene.add.image(spot.x, spot.y, key), key)
      .setScale(spot.scale).setDepth(spot.depth + 0.1).setVisible(s.visible);
    doll.setData('spot', spot);
    s.setData('doll', doll);
    if (landed) {
      s.setX(this._homeX(s)).setAlpha(BEHIND_DOLL);
      return;
    }
    doll.setY(spot.y - DOLL_DROP.from * spot.scale);
    await Promise.all([
      this.tween({ targets: s, x: this._homeX(s), alpha: BEHIND_DOLL, duration: 300 }),
      this.tween({ targets: doll, y: spot.y, duration: 300, ease: 'Quad.easeIn' }),
    ]);
    this.playSound('substitute_land');
    await this.tween({ targets: doll, y: spot.y - DOLL_DROP.bounce * spot.scale, duration: 100, yoyo: true, ease: 'Quad.easeOut' });
    doll.setY(spot.y);
    this.playSound('substitute_land');
  }

  /** Blink a target candidate (PokeRogue's target select: alpha 1 ↔ 0.25 over 450 ms). */
  blink(battlerIndex) {
    this.stopBlink();
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    const sprites = [s, s.getData('doll')].filter(Boolean);
    this._blink = { sprites, tween: this.scene.tweens.add({ targets: sprites, alpha: 0.25, duration: 450, yoyo: true, repeat: -1 }) };
  }

  stopBlink() {
    if (!this._blink) return;
    this._blink.tween.stop();
    for (const s of this._blink.sprites) s.setAlpha(this._alphaOf(s));
    this._blink = null;
  }

  // ─── Catching ─────────────────────────────────────────────────────────────

  /** The thrown ball's sprite, or null. */
  get ball() {
    return this._throw?.ball ?? null;
  }

  /**
   * Throw a ball at a battler (ballThrow.js); the Pokémon is drawn into it unless the throw is `blocked`: knocked away
   * by its `'trainer'`, or `'dodged'`.
   */
  async throwBall(ballId, target, { blocked = null } = {}) {
    this._endThrow();
    const from = await this._windUp();
    const thrown = new BallThrow(this, ballId, target);
    this._throw = thrown;
    const flight = blocked === 'dodged' ? thrown.miss(from) : blocked ? thrown.block(from) : thrown.capture(from);
    await Promise.all([flight, this._followThrough()]);
    if (!blocked) return;
    this._endThrow();
    const s = this.sprites[target];
    if (s) s.x = this._homeX(s);
  }

  _endThrow() {
    this._throw?.destroy();
    this._throw = null;
  }

  /** Fly a thrown thing in a spinning arc to a point. */
  async _arc(obj, x, y) {
    await Promise.all([
      this.tween({ targets: obj, x, duration: 500, ease: 'Linear' }),
      this.tween({ targets: obj, y: y - 30, duration: 250, ease: 'Sine.easeOut', yoyo: true }),
      this.tween({ targets: obj, angle: 720, duration: 500 }),
    ]);
    obj.y = y;
  }

  /** The ball rocks once. */
  async shake() {
    await this._throw?.shake();
  }

  /** The Pokémon breaks out. */
  async breakFree(target) {
    if (this._throw) await this._throw.breakOut();
    this._endThrow();
    const s = this.sprites[target];
    if (!s) return;
    s.setVisible(true).setScale(s.getData('spot').scale).setX(this._homeX(s));
    this.dollOf(target)?.setVisible(true);
  }

  /** Caught: the ball clicks shut, and lies there a while with the battle going on. Resolves as the fanfare is due. */
  async caught() {
    const thrown = this._throw;
    await thrown?.caught(() => { if (this._throw === thrown) this._throw = null; });
  }

  // ─── Safari Zone ──────────────────────────────────────────────────────────

  /** Where the player stands: over their Pokémon's place, cut off by the message box as the games' back sprites are. */
  _playerSpot() {
    return { x: this.layout.battlers[0].x, y: this.layout.bottomY };
  }

  /** Put the player on the field, where their Pokémon would be (a Safari Zone battle sends none out). */
  showPlayer(key) {
    const at = this._playerSpot();
    // Phaser counts the whole sheet as one frame more.
    this._poses = THROW_POSES[(this.scene.textures.get(key)?.frameTotal ?? 0) - 1] ?? null;
    this.player?.destroy();
    this.player = this.scene.add.image(at.x, at.y, key, this._poses?.idle ?? 0).setOrigin(0.5, 1).setDepth(20);
    return this.player;
  }

  async _pose(frames) {
    for (const [frame, ticks] of frames) {
      this.player.setFrame(frame);
      await this.wait(ticks * 1000 / 60);
    }
  }

  /** The player draws their arm back; answers where the throw starts (off the left edge with nobody on screen). */
  async _windUp() {
    if (!this.player) return { x: 40, y: 120 };
    if (this._poses) await this._pose(this._poses.windUp);
    return { x: this.player.x + HAND.x, y: this.player.y + HAND.y };
  }

  async _followThrough() {
    if (!this.player || !this._poses) return;
    await this._pose(this._poses.release);
    this.player.setFrame(this._poses.idle);
  }

  /**
   * Throw bait (it lands at the Pokémon's feet) or a rock (it hits the Pokémon).
   * @param {'bait'|'rock'} thrown
   * @param {number} target battlerIndex
   */
  async throwSafariItem(thrown, target) {
    const spot = this.layout.battlers[target] ?? this.layout.battlers[1];
    const from = await this._windUp();
    const item = this.scene.add.image(from.x, from.y, SAFARI_ITEMS[thrown].key).setDepth(60);
    const rock = thrown === 'rock';
    await Promise.all([
      this._arc(item, rock ? spot.x : spot.x - 24, rock ? spot.y - 30 * spot.scale : spot.y - 4),
      this._followThrough(),
    ]);
    if (!rock) await this.wait(300);
    item.destroy();
  }

  /** The wild Pokémon's turn: angry, it shakes; eating, it bobs; watching, it stands still. */
  async safariReaction(battlerIndex, reaction) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible || reaction === 'watching') return;
    const spot = s.getData('spot');
    if (reaction === 'angry') {
      await this.tween({ targets: s, x: { from: spot.x - 3, to: spot.x + 3 }, duration: 50, yoyo: true, repeat: 3 });
      s.x = spot.x;
      return;
    }
    await this.tween({ targets: s, y: spot.y + 4, duration: 130, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' });
    s.y = spot.y;
  }

  // ─── Enemy trainer ────────────────────────────────────────────────────────

  /** The enemy's Pokémon that can be seen on the field. */
  _enemiesShown() {
    return Object.entries(this.sprites).filter(([bi, s]) => Number(bi) % 2 === 1 && s.visible && s.alpha > 0).map(([, s]) => s);
  }

  /**
   * Where the trainer stands: on the enemy base, feet a little below its middle; with Pokémon of theirs still out
   * (`_trainerAside`), to the right of them, as far as the screen goes.
   */
  _trainerSpot() {
    const { enemy: base, scale } = this.layout.arena;
    const spot = { x: base.x, y: base.y + 8 * scale, scale };
    if (this._trainerAside) {
      const rightmost = Math.max(base.x, ...this._enemiesShown().map(s => s.x));
      const half = (this.trainer?.displayWidth ?? 0) / 2;
      spot.x = Math.max(base.x, Math.min(rightmost + TRAINER_ASIDE * scale, this.layout.full.width - half));
    }
    return spot;
  }

  /** Put the enemy trainer on the enemy base (shown from the start of a trainer battle). */
  showTrainer(key) {
    this._trainerAside = false;
    const at = this._trainerSpot();
    this.trainer?.destroy();
    this.trainer = this.scene.add.image(at.x, at.y, key).setOrigin(0.5, 1).setScale(at.scale).setDepth(5);
    return this.trainer;
  }

  /**
   * The trainer slides off to the right: before their first Pokémon comes out, and after a mid-battle line, when
   * the Pokémon that stepped back for it come back.
   */
  async trainerOut() {
    const t = this.trainer;
    if (!t?.visible) return;
    await this.tween({ targets: t, x: this.layout.full.width + t.displayWidth, duration: 400, ease: 'Sine.easeIn' });
    t.setVisible(false);
    const back = this._steppedBack ?? [];
    this._steppedBack = null;
    await Promise.all(back.map(s => this.tween({ targets: s, alpha: this._alphaOf(s), duration: 200 })));
  }

  /**
   * The trainer slides back in: after the battle is won or lost, or mid-battle to say a line (`mid`), when the
   * enemy's Pokémon on the field fade out so the trainer doesn't stand on them. After a loss their Pokémon stay, and
   * the trainer stands beside them.
   * @param {{mid?: boolean}} [opts]
   */
  async trainerIn({ mid = false } = {}) {
    const t = this.trainer;
    if (!t || t.visible) return;
    const shown = this._enemiesShown();
    this._trainerAside = !mid && shown.length > 0;
    const at = this._trainerSpot();
    t.setPosition(this.layout.full.width + t.displayWidth, at.y).setVisible(true);
    const fade = mid ? shown.flatMap(s => [s, s.getData('doll')].filter(Boolean)) : [];
    this._steppedBack = fade;
    await Promise.all([
      this.tween({ targets: t, x: at.x, duration: 400, ease: 'Sine.easeOut' }),
      fade.length ? this.tween({ targets: fade, alpha: 0, duration: 200 }) : null,
    ]);
  }

  destroy() {
    this.stopBlink();
    this._sparkles?.remove?.();
    this._sparkles = null;
    this.trainer?.destroy();
    this.player?.destroy();
    for (const s of Object.values(this.sprites)) {
      this._dropDoll(s);
      s.destroy();
    }
    this._endThrow();
    this.bg.destroy();
    for (const b of this.bases) b.destroy();
  }
}
