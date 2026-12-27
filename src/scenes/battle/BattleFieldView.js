import { arenaTextures, pokemonSprite, ballSprite, SAFARI_ITEMS, GHOST_SPRITE } from './assets.js';
import { footOrigin } from './spriteFeet.js';
import { statChangeFx, terastallizeFx, teraSparkle, SPARKLE_EVERY } from './pokerogueFx.js';
import { applyTeraLook } from './teraPipeline.js';

/**
 * The arena and the battlers on it: background, the two bases, one sprite per battlerIndex, the thrown
 * ball, and the short animations the event steps call for (send-out, recall, faint, hit blink, attack
 * lunge, stat change, Terastallize, catch). Every animation returns a Promise; `speed` scales them all.
 */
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

/** Stars in the shiny sparkle. */
const SPARKLE_COUNT = 8;

export default class BattleFieldView {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').BattleLayout} layout
   * @param {{background?: string, speed?: number}} [opts]
   */
  constructor(scene, layout, { background = 'field', speed = 1 } = {}) {
    this.scene = scene;
    this.layout = layout;
    this.speed = speed;
    const tex = arenaTextures(background);
    const bg = layout.arena.background;
    this.bg = scene.add.image(bg.x, bg.y, tex.bg.key).setScale(bg.scale).setDepth(0);
    this.bases = [layout.arena.player, layout.arena.enemy].map(spot => scene.add.image(spot.x, spot.y, tex.base.key)
      .setScale(layout.arena.scale * spot.scaleX, layout.arena.scale).setDepth(1));
    /** @type {Record<number, Phaser.GameObjects.Image>} */
    this.sprites = {};
    /** @type {Map<string, number>} texture key → origin y at the feet */
    this._feet = new Map();
    this.ball = null;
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
    const old = this.layout;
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
      s.setData('spot', spot).setPosition(spot.x, spot.y).setDepth(spot.depth);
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
    const was = old?.battlers[this._ballTarget];
    const now = layout.battlers[this._ballTarget];
    if (this.ball && was && now) this.ball.setPosition(this.ball.x + now.x - was.x, this.ball.y + now.y - was.y);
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
   * one, and a Pokémon with no back sprite (the Gen 9 ones) shows its front. A female's own sprite comes first.
   */
  textureFor(b) {
    if (b.ghost && this.scene.textures.exists(GHOST_SPRITE.key)) return GHOST_SPRITE.key;
    const shiny = !!b.shiny;
    const faces = b.side === 0 ? [true, false] : [false];
    for (const back of faces) {
      for (const s of shiny ? [true, false] : [false]) {
        for (const gender of [b.gender, null]) {
          const key = pokemonSprite(b.species, { back, shiny: s, gender }).key;
          if (this.scene.textures.exists(key)) return key;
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
    this._texture(s, this.textureFor(b));
    s.setPosition(spot.x, spot.y).setScale(spot.scale).setDepth(spot.depth).setAlpha(1).clearTint().setVisible(false);
    s.setData('spot', spot);
    this.setTera(b.battlerIndex, b.teraType ?? null);
    return s;
  }

  /** Swap a battler's sprite (Transform, a form change). */
  setSprite(b) {
    const s = this.sprites[b.battlerIndex];
    if (s) this._texture(s, this.textureFor(b));
  }

  /**
   * Bring a battler onto the field: out of a ball (a flash and a grow) or, for a wild Pokémon, sliding in.
   * A shiny Pokémon sparkles once it is in place (pokeemerald / pokecrystal's shiny animation; the engine only
   * marks a Pokémon shiny from Gen 2).
   */
  async sendOut(b, { ball = true, ballId = 'poke_ball' } = {}) {
    const s = this.place(b);
    const spot = s.getData('spot');
    s.setVisible(true);
    if (!ball) {
      s.x = spot.x + (b.side === 1 ? -this.layout.full.width : this.layout.full.width) / 2;
      await this.tween({ targets: s, x: spot.x, duration: 600, ease: 'Sine.easeOut' });
      if (b.shiny) await this.shinySparkle(b.battlerIndex);
      return;
    }
    const key = this._ballKey(ballId);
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
    if (!s?.visible) return;
    s.setTintFill?.(0xf87878);
    await this.tween({ targets: s, scale: 0, duration: 250, ease: 'Sine.easeIn' });
    s.setVisible(false).clearTint();
  }

  /** Drop out of view. */
  async faint(battlerIndex) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    const spot = s.getData('spot');
    await this.tween({ targets: s, y: spot.y + 40, alpha: 0, duration: 350, ease: 'Sine.easeIn' });
    s.setVisible(false).setAlpha(1).setY(spot.y);
  }

  /** A wild Pokémon runs off. */
  async flee(battlerIndex) {
    const s = this.sprites[battlerIndex];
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
    if (moving) {
      moving.setData('spot', to).setDepth(to.depth);
      jobs.push(this.tween({ targets: moving, x: to.x, y: to.y, scale: to.scale, duration: 300 }));
    }
    if (other) {
      other.setData('spot', back).setDepth(back.depth);
      jobs.push(this.tween({ targets: other, x: back.x, y: back.y, scale: back.scale, duration: 300 }));
    }
    await Promise.all(jobs);
  }

  /** The attacker lunges toward its target. */
  async lunge(battlerIndex) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    const spot = s.getData('spot');
    const dx = spot.side === 0 ? 8 : -8;
    await this.tween({ targets: s, x: spot.x + dx, duration: 90, yoyo: true, ease: 'Sine.easeOut' });
    s.x = spot.x;
  }

  /** The target blinks as it's hit. */
  async hit(battlerIndex) {
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    await this.tween({ targets: s, alpha: 0, duration: 60, yoyo: true, repeat: 2 });
    s.setAlpha(1);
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
    await this.tween({ targets: s, alpha: 1, duration: 500 });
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

  /** Substitute: the battler shows faded while its doll stands in front. */
  substitute(battlerIndex, on) {
    const s = this.sprites[battlerIndex];
    if (s) s.setAlpha(on ? 0.45 : 1);
  }

  /** Blink a target candidate (PokeRogue's target select: alpha 1 ↔ 0.25 over 450 ms). */
  blink(battlerIndex) {
    this.stopBlink();
    const s = this.sprites[battlerIndex];
    if (!s?.visible) return;
    this._blink = { sprite: s, tween: this.scene.tweens.add({ targets: s, alpha: 0.25, duration: 450, yoyo: true, repeat: -1 }) };
  }

  stopBlink() {
    if (!this._blink) return;
    this._blink.tween.stop();
    this._blink.sprite.setAlpha(1);
    this._blink = null;
  }

  // ─── Catching ─────────────────────────────────────────────────────────────

  _ballKey(ballId) {
    const b = ballSprite(ballId);
    return this.scene.textures.exists(b.key) ? b.key : b.fallback;
  }

  /** Throw a ball at a battler; it's drawn into the ball unless the throw is blocked. */
  async throwBall(ballId, target, { blocked = false } = {}) {
    this.ball?.destroy();
    const spot = this.layout.battlers[target] ?? this.layout.battlers[1];
    const from = await this._windUp();
    const ball = this.scene.add.image(from.x, from.y, this._ballKey(ballId)).setScale(0.4).setDepth(60);
    this.ball = ball;
    this._ballTarget = target;
    const endY = spot.y - 40 * spot.scale;
    await Promise.all([this._arc(ball, spot.x, endY), this._followThrough()]);
    if (blocked) {
      await this.tween({ targets: ball, x: spot.x - 40, y: spot.y + 10, alpha: 0, duration: 300 });
      ball.destroy();
      this.ball = null;
      return;
    }
    const s = this.sprites[target];
    if (s?.visible) {
      s.setTintFill?.(0xf8f8f8);
      await this.tween({ targets: s, scale: 0, duration: 250, ease: 'Sine.easeIn' });
      s.setVisible(false).clearTint();
    }
    await this.tween({ targets: ball, y: spot.y - 6, duration: 300, ease: 'Bounce.easeOut' });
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

  async shake() {
    if (!this.ball) return;
    await this.tween({ targets: this.ball, angle: { from: 0, to: 20 }, duration: 120, yoyo: true, ease: 'Sine.easeInOut' });
    await this.tween({ targets: this.ball, angle: { from: 0, to: -20 }, duration: 120, yoyo: true, ease: 'Sine.easeInOut' });
    await this.wait(250);
  }

  /** The Pokémon breaks out. */
  async breakFree(target) {
    this.ball?.destroy();
    this.ball = null;
    const s = this.sprites[target];
    if (!s) return;
    const spot = s.getData('spot');
    s.setVisible(true).setScale(0);
    await this.tween({ targets: s, scale: spot.scale, duration: 250, ease: 'Back.easeOut' });
  }

  /** Caught: the ball dims and stays. */
  async caught() {
    if (!this.ball) return;
    this.ball.setTint(0x808080);
    await this.wait(400);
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

  /** Where the trainer stands: on the enemy base, feet a little below its middle. */
  _trainerSpot() {
    const base = this.layout.arena.enemy;
    return { x: base.x, y: base.y + 8 * this.layout.arena.scale, scale: this.layout.arena.scale };
  }

  /** Put the enemy trainer on the enemy base (shown from the start of a trainer battle). */
  showTrainer(key) {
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
    if (back.length) await this.tween({ targets: back, alpha: 1, duration: 200 });
  }

  /**
   * The trainer slides back in: after the battle is won or lost, or mid-battle to say a line (`mid`), when the
   * enemy's Pokémon on the field fade out so the trainer doesn't stand on them.
   * @param {{mid?: boolean}} [opts]
   */
  async trainerIn({ mid = false } = {}) {
    const t = this.trainer;
    if (!t || t.visible) return;
    const at = this._trainerSpot();
    t.setPosition(this.layout.full.width + t.displayWidth, at.y).setVisible(true);
    const fade = mid
      ? Object.entries(this.sprites).filter(([bi, s]) => Number(bi) % 2 === 1 && s.visible && s.alpha > 0).map(([, s]) => s)
      : [];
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
    for (const s of Object.values(this.sprites)) s.destroy();
    this.ball?.destroy();
    this.bg.destroy();
    for (const b of this.bases) b.destroy();
  }
}
