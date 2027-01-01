import { ballArt, ballSprite, EFFECTS } from './assets.js';
import {
  FRAME_MS, FEET_Y, HIT_Y, SPRAY_Y, REST_Y, CLOSED, FLIGHT_FRAMES, DRAW_IN_FRAMES, DRAW_IN_SOUNDS, SHAKE_FRAMES, SHAKE_SOUNDS,
  BREAK_OUT_AT, BREAK_OUT_FRAMES, BREAK_OUT_SOUNDS, CAUGHT_FRAMES, CAUGHT_END, CAUGHT_SOUNDS, STAR_COUNT, STAR_FRAME,
  BLOCK_SOUNDS, SPLAT, KNOCKED, DODGE_END, DODGE_SOUNDS, SPRAY_FRAMES,
  ballLook, spray, sprayCount, flight, drawIn, shake, breakOut, caught, splatShown, dodge, missed,
} from './ballFrames.js';

const BALL_DEPTH = 60;
/** Over the background and the bases, under everything that stands on them. */
const FLASH_DEPTH = 2;
/** An item icon's ball is 18 px wide; a thrown one is 16. */
const ICON_SCALE = 16 / 18;

/**
 * One thrown Poké Ball on a BattleFieldView: FireRed's animation (ballFrames.js) drawn at its target's spot and size.
 * A ball FireRed doesn't have is thrown as its item icon, which can't open.
 */
export default class BallThrow {
  /**
   * @param {import('./BattleFieldView.js').default} field
   * @param {string} ballId
   * @param {number} target battlerIndex; an empty spot stands for the first enemy's
   */
  constructor(field, ballId, target) {
    this.field = field;
    this.target = target;
    const { textures, add } = field.scene;
    const art = ballArt(ballId);
    this.name = art?.name ?? 'poke';
    this.sheet = !!art && textures.exists(art.key);
    const icon = ballSprite(ballId);
    this.ball = this.sheet ? add.image(0, 0, art.key, CLOSED) : add.image(0, 0, textures.exists(icon.key) ? icon.key : icon.fallback);
    this.ball.setDepth(BALL_DEPTH);
    /** The ball's place from the target's middle, in GBA pixels. */
    this.at = { x: 0, y: HIT_Y };
    this.shakes = 0;
    /** What is drawn besides the ball, gone with it. */
    this._extras = new Set();
    this._counter = null;
    this.destroyed = false;
  }

  /** The target's spot; the last one it had if a new layout has none. */
  get spot() {
    const { battlers } = this.field.layout;
    this._spot = battlers[this.target] ?? battlers[1] ?? this._spot;
    return this._spot;
  }

  /** A place from the target's middle, on the screen. */
  _screen(x, y) {
    const { spot } = this;
    return { x: spot.x + x * spot.scale, y: spot.y + (y - FEET_Y) * spot.scale };
  }

  _put(obj, x, y, scale = 1) {
    const at = this._screen(x, y);
    return obj.setPosition(at.x, at.y).setScale(scale * this.spot.scale);
  }

  /** Put the ball where it is now: after each move, and when the layout changes. */
  place(at = this.at) {
    this.at = at;
    this._put(this.ball, at.x, at.y, this.sheet ? 1 : ICON_SCALE);
  }

  _open(frame) {
    if (this.sheet) this.ball.setFrame(frame);
  }

  _extra(obj) {
    this._extras.add(obj);
    return obj;
  }

  _drop(...objs) {
    for (const o of objs) {
      if (!o) continue;
      this._extras.delete(o);
      o.destroy();
    }
  }

  /**
   * Run `draw(frame)` over a number of frames, with the sounds that go with them. Frames a slow screen skips aren't
   * drawn, but their sounds play.
   */
  _run(frames, draw, sounds = {}, from = 0) {
    let last = from - 1;
    const go = (frame) => {
      if (this.destroyed || frame <= last) return;
      while (last < frame) if (sounds[++last]) this.field.playSound(sounds[last]);
      draw(frame);
    };
    go(from);
    return new Promise((resolve) => {
      this._counter = this.field.scene.tweens.addCounter({
        from,
        to: frames,
        duration: this.field.ms((frames - from) * FRAME_MS),
        onUpdate: tween => go(Math.floor(tween.getValue())),
        onComplete: () => {
          go(frames);
          resolve();
        },
      });
    });
  }

  // ─── The parts ────────────────────────────────────────────────────────────

  /** From the thrower to the target. `each(frame)` draws what else is going on; the sounds are for this part. */
  _fly(from, { frames = FLIGHT_FRAMES, sounds = {}, after = () => {}, each = () => {} } = {}) {
    return this._run(frames, (f) => {
      if (f <= FLIGHT_FRAMES) {
        const to = this._screen(0, HIT_Y);
        const { t, lift } = flight(f);
        this.place({ x: 0, y: HIT_Y }); // for its size
        this.ball.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - lift);
      } else after(f - FLIGHT_FRAMES);
      each(f);
    }, { 0: 'ball_throw', ...sounds });
  }

  /** The throw, and the Pokémon drawn into the ball. */
  async capture(from) {
    await this._fly(from);
    if (this.destroyed) return;
    const show = this._burst();
    const s = this.field.sprites[this.target];
    const mon = s?.visible ? s : null;
    this.field.dollOf(this.target)?.setVisible(false); // back if it breaks out
    await this._run(DRAW_IN_FRAMES, (f) => {
      const { ball, ...rest } = drawIn(f);
      this._open(ball.frame);
      this.place({ x: 0, y: ball.y });
      show(mon, f, rest);
    }, DRAW_IN_SOUNDS);
    show.end();
  }

  /** A trainer knocks the ball out of the air. */
  async block(from) {
    const { scene, layout } = this.field;
    const splat = this._extra(scene.add.image(0, 0, EFFECTS.ballBlock.key).setDepth(BALL_DEPTH + 1).setAlpha(SPLAT.alpha).setVisible(false));
    const start = this._screen(0, HIT_Y);
    const away = Math.ceil(Math.min((layout.full.height + 8 - start.y) / KNOCKED.y, (start.x + 8) / -KNOCKED.x));
    await this._fly(from, {
      frames: FLIGHT_FRAMES + Math.max(1, away),
      sounds: BLOCK_SOUNDS,
      after: t => this.ball.setPosition(start.x + KNOCKED.x * t, start.y + KNOCKED.y * t),
      each: f => this._put(splat, SPLAT.x, SPLAT.y, SPLAT.scale).setVisible(splatShown(f)),
    });
  }

  /** The Pokémon steps out of the ball's way. */
  async miss(from) {
    const s = this.field.sprites[this.target];
    await this._fly(from, {
      frames: DODGE_END,
      sounds: DODGE_SOUNDS,
      after: (t) => {
        const at = missed(t);
        this.ball.setVisible(!!at);
        if (at) this.place(at);
      },
      each: (f) => {
        const { x, y } = dodge(f);
        s?.setPosition(this.spot.x + x * this.spot.scale, this.spot.y + y * this.spot.scale);
      },
    });
  }

  /** The ball rocks once. */
  async shake() {
    const n = this.shakes++;
    await this._run(SHAKE_FRAMES, (f) => {
      const { x, angle } = shake(f, n);
      this.place({ x, y: REST_Y });
      this.ball.setAngle(angle);
    }, SHAKE_SOUNDS);
  }

  /** The ball opens and the Pokémon is back out. */
  async breakOut() {
    const s = this.field.sprites[this.target];
    let show = null;
    await this._run(BREAK_OUT_FRAMES, (f) => {
      const { ball, ...rest } = breakOut(f);
      this.ball.setVisible(!!ball);
      if (ball) this._open(ball.frame);
      if (f < BREAK_OUT_AT) return;
      show ??= this._burst();
      s?.setVisible(true);
      show(s, f - BREAK_OUT_AT, rest);
    }, BREAK_OUT_SOUNDS);
    show?.end();
  }

  /**
   * The ball clicks shut. Resolves when the fanfare is due; the ball lies there a while longer, then fades away
   * (`onGone`) with the battle going on.
   */
  async caught(onGone) {
    const { scene } = this.field;
    const stars = Array.from({ length: STAR_COUNT }, () => this._extra(
      scene.add.image(0, 0, EFFECTS.ballParticles.key, STAR_FRAME).setDepth(BALL_DEPTH + 1).setVisible(false)));
    const draw = (f) => {
      const look = caught(f);
      const light = Math.round(255 * (1 - look.dark));
      this.ball.setTint(light * 0x10101).setAlpha(look.alpha);
      stars.forEach((star, i) => {
        const at = look.stars[i];
        star.setVisible(!!at);
        if (at) this._put(star, this.at.x + at.x, this.at.y + at.y);
      });
    };
    await this._run(CAUGHT_FRAMES, draw, CAUGHT_SOUNDS);
    this._drop(...stars);
    if (this.destroyed) return;
    stars.length = 0;
    this._run(CAUGHT_END, draw, {}, CAUGHT_FRAMES + 1).then(() => {
      if (this.destroyed) return;
      this.destroy();
      onGone?.();
    });
  }

  /**
   * What happens around an opening ball: its particles, the backdrop's flash, and the Pokémon changing size and colour.
   * Returns `show(sprite, frame, {mon, tint, white})`; `show.end()` puts the Pokémon right and leaves the last
   * particles to finish.
   */
  _burst() {
    const { scene, layout } = this.field;
    const { colour } = ballLook(this.name);
    const from = { x: this.at.x, y: this.at.y + SPRAY_Y };
    const { x, y, width, height } = layout.full;
    const flash = this._extra(scene.add.rectangle(x + width / 2, y + height / 2, width, height, 0xffffff, 1).setDepth(FLASH_DEPTH).setAlpha(0));
    const bits = Array.from({ length: sprayCount(this.name) }, () => this._extra(
      scene.add.image(0, 0, EFFECTS.ballParticles.key, 0).setDepth(BALL_DEPTH + 1).setVisible(false)));
    let shade = null;
    let sprite = null;
    const show = (s, f, { mon, tint, white }) => {
      flash.setAlpha(white);
      if (f <= SPRAY_FRAMES + 1) {
        spray(this.name, f).forEach((p, i) => {
          bits[i].setVisible(!!p);
          if (p) this._put(bits[i], from.x + p.x, from.y + p.y).setFrame(p.frame).setFlipX(p.flip);
        });
      }
      if (!s) return;
      sprite = s;
      if (!shade) {
        // The Pokémon in the ball's one colour, over itself: how solid it is makes the mix.
        shade = this._extra(scene.add.image(s.x, s.y, s.texture.key, s.frame?.name).setDepth(s.depth));
        shade.setOrigin(s.originX, s.originY).setTintFill(colour);
      }
      s.setVisible(!!mon);
      shade.setVisible(!!mon).setAlpha(tint * s.alpha);
      if (!mon) return;
      // Its feet are where its spot is; sizes and heights here are about its middle.
      for (const o of [s, shade]) this._put(o, 0, mon.y + FEET_Y * mon.scale, mon.scale);
    };
    show.end = () => {
      this._drop(flash, shade, ...bits);
      if (sprite && !this.destroyed) sprite.setPosition(this.spot.x, this.spot.y).setScale(sprite.visible ? this.spot.scale : 0);
    };
    return show;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._counter?.stop?.();
    this._drop(...this._extras);
    this.ball.destroy();
  }
}
