/**
 * The Poké Ball throw, frame by frame at the GBA's 60 fps (pokefirered `src/battle_anim_special.c`). No Phaser:
 * ballThrow.js draws it. Places are GBA pixels from the middle of the Pokémon thrown at.
 *
 * The ball flies in an arc and opens over the Pokémon in a spray of particles; the Pokémon takes the ball's colour and
 * is drawn up into it; the ball closes, drops, bounces four times and rocks. Then it clicks shut with three stars, or
 * bursts open again.
 */

const TURN = 256;
const sin = (angle, amplitude) => amplitude * Math.sin(angle * 2 * Math.PI / TURN);
const cos = (angle, amplitude) => amplitude * Math.cos(angle * 2 * Math.PI / TURN);
const clamp01 = v => Math.min(1, Math.max(0, v));

export const FRAME_MS = 1000 / 60;

/** Where the ball opens, and where it comes to rest. */
export const HIT_Y = -16;
export const REST_Y = 24;
/** How far below its middle a Pokémon's feet are, for where the ground is. */
export const FEET_Y = 30;
/** The particles come out of the ball's upper half. */
export const SPRAY_Y = -5;

/** The ball sheet's frames. */
export const CLOSED = 0;
export const HALF_OPEN = 1;
export const OPEN = 2;
/** Frames a ball holds each picture for as it opens or closes. */
const HINGE = 5;

// ─── The balls ──────────────────────────────────────────────────────────────

const rgb = (r, g, b) => [r, g, b].reduce((n, c) => n * 256 + Math.floor((c * 255) / 31), 0);

/** What each ball does as it opens: the colour a Pokémon takes in it, its particles' pictures and how they fly. */
export const BALLS = Object.freeze({
  poke: { colour: rgb(31, 22, 30), look: 'regular', spray: 'spiral' },
  great: { colour: rgb(16, 23, 30), look: 'regular', spray: 'twice' },
  safari: { colour: rgb(23, 30, 20), look: 'regular', spray: 'slow' },
  ultra: { colour: rgb(31, 31, 15), look: 'dot', spray: 'ten' },
  master: { colour: rgb(23, 20, 28), look: 'star', spray: 'crossed' },
  net: { colour: rgb(21, 31, 25), look: 'bubble', spray: 'slow' },
  dive: { colour: rgb(12, 25, 30), look: 'bubble', spray: 'tall' },
  nest: { colour: rgb(30, 27, 10), look: 'heart', spray: 'ten' },
  repeat: { colour: rgb(31, 24, 16), look: 'dot', spray: 'bow' },
  timer: { colour: rgb(29, 30, 30), look: 'dot', spray: 'wide' },
  luxury: { colour: rgb(31, 17, 10), look: 'twinkle', spray: 'twice' },
  premier: { colour: rgb(31, 9, 10), look: 'twinkle', spray: 'petals' },
});

/** A ball's effects by its art name; one FireRed doesn't have opens like a POKé BALL. */
export const ballLook = name => BALLS[name] ?? BALLS.poke;

// ─── Particles ──────────────────────────────────────────────────────────────

const REGULAR = [[0], [1], [2], [0, true], [2], [1]];
/** A particle's picture `t` frames after it came out: [frame, flipped]. */
const LOOKS = {
  regular: t => REGULAR[t % REGULAR.length],
  star: () => [3],
  bubble: () => [4],
  heart: () => [5],
  twinkle: t => [6 + (Math.floor(t / 4) % 2)],
  dot: () => [7],
};
/** The master ball's particle is the star a caught ball gives off. */
export const STAR_FRAME = 3;

const LIFE = 51;
const ring = (count, step, make) => Array.from({ length: count }, (_, i) => make(i * step, i));
/** A particle turning `turn` a frame as it goes out `dx` and `dy` a frame. */
const fan = (angle, turn, dx, dy, born = 0) => ({ born, life: LIFE, at: t => [sin(angle + turn * t, dx * t), cos(angle + turn * t, dy * t)] });
const EIGHTH = TURN / 8;

/** Every spray's particles: the frame each comes out, how long it lasts, and where it is `t` frames later. */
const SPRAYS = {
  spiral: ring(16, EIGHTH, (a, i) => ({ born: i, life: 25, at: t => [sin(a, 2 * t), cos(a, 2 * t)] })),
  twice: [0, 9].flatMap(born => ring(8, EIGHTH, a => fan(a, 8, 2, 2, born))),
  slow: ring(8, EIGHTH, a => fan(a, 4, 1, 1)),
  ten: ring(10, 25, a => fan(a, 5, 1, 1)),
  crossed: [[2, 1], [1, 2]].flatMap(([dx, dy]) => ring(8, EIGHTH, a => fan(a, 8, dx, dy))),
  tall: ring(8, EIGHTH, a => fan(a, 10, 1, 2)),
  wide: ring(8, EIGHTH, a => fan(a, 10, 2, 1)),
  bow: ring(12, 21, a => ({ born: 0, life: LIFE, at: t => [sin(a + 6 * t, t), cos(a + 6 * t, sin(a + 6 * t, t))] })),
  petals: ring(8, EIGHTH, a => ({ born: 0, life: LIFE, at: t => [sin(a + 10 * t, t), cos(a + 10 * t, sin((a + 10 * t) & 0x3F, t))] })),
};

/** How many particles a ball sprays. */
export const sprayCount = name => SPRAYS[ballLook(name).spray].length;
/** Frames until the last particle of any ball is gone. */
export const SPRAY_FRAMES = Math.max(...Object.values(SPRAYS).flat().map(p => p.born + p.life));

/**
 * A ball's particles `f` frames after it opened, from where they come out.
 * @returns {({x: number, y: number, frame: number, flip: boolean}|null)[]} null: not out yet, or gone
 */
export function spray(name, f) {
  const { look, spray: pattern } = ballLook(name);
  return SPRAYS[pattern].map(({ born, life, at }) => {
    const t = f - born;
    if (t < 0 || t >= life) return null;
    const [x, y] = at(t);
    const [frame, flip = false] = LOOKS[look](t);
    return { x, y, frame, flip };
  });
}

// ─── The throw ──────────────────────────────────────────────────────────────

export const FLIGHT_FRAMES = 34;
const ARC = 40;
/** How far along the throw is (0–1), and how far above the straight line. */
export function flight(f) {
  const t = clamp01(f / FLIGHT_FRAMES);
  return { t, lift: sin(t * TURN / 2, ARC) };
}

/** A ball's picture as it opens. */
const opening = f => (f < HINGE ? HALF_OPEN : OPEN);

// ─── Drawn in ───────────────────────────────────────────────────────────────

const FADE = 16;
/** The backdrop's white flash: up over 16 frames and back down. */
const flash = f => clamp01(f <= FADE ? f / FADE : 2 - f / FADE);

const SHRINK_AT = 10;
const SHRINK_FRAMES = 28;
const CLOSE_AT = SHRINK_AT + SHRINK_FRAMES + 2;
const DROP_AT = CLOSE_AT + 2 * HINGE;

/** The ball's height above the ground from its drop on, and the frames it lands on. */
const { heights: DROP, landings: LANDINGS } = (() => {
  const heights = [];
  const landings = [];
  let angle = 0;
  let amplitude = -REST_Y + HIT_Y;
  let down = true;
  while (landings.length < 4) {
    heights.push(cos(angle, amplitude));
    const step = landings.length + 4;
    angle += down ? step : -step;
    if (down && angle >= TURN / 4) {
      landings.push(DROP_AT + heights.length - 1);
      amplitude += 10;
      down = false;
    } else if (!down && angle <= 0) {
      angle = 0;
      down = true;
    }
  }
  heights.push(0);
  return { heights, landings };
})();

export const DRAW_IN_FRAMES = DROP_AT + DROP.length - 1;
export const DRAW_IN_SOUNDS = Object.freeze({
  0: 'ball_open',
  [SHRINK_AT + 11]: 'ball_in',
  ...Object.fromEntries(LANDINGS.map((f, i) => [f, `ball_bounce_${i + 1}`])),
});

/**
 * From the ball opening over the Pokémon to it lying still.
 * @returns {{ball: {y: number, frame: number}, mon: {scale: number, y: number}|null, tint: number, white: number}}
 *   `mon` is the Pokémon's size and its middle's height (null: inside the ball); `tint` how far it is in the ball's
 *   colour and `white` how white the backdrop is, 0–1
 */
export function drawIn(f) {
  const t = Math.max(0, f - SHRINK_AT);
  const inside = t > SHRINK_FRAMES;
  const frame = f < CLOSE_AT ? opening(f) : f < CLOSE_AT + HINGE ? HALF_OPEN : CLOSED;
  return {
    ball: { y: f < DROP_AT ? HIT_Y : REST_Y + DROP[Math.min(f - DROP_AT, DROP.length - 1)], frame },
    mon: inside ? null : { scale: 256 / (256 + 32 * t), y: t && (HIT_Y * t) / SHRINK_FRAMES },
    tint: clamp01(f / FADE),
    white: flash(f),
  };
}

// ─── Rocking ────────────────────────────────────────────────────────────────

const REST_FRAMES = 31;
/** One way, a pause, further the other way, and back: [frames, direction]. */
const ROCK = [[8, 1], [1, 0], [13, -1], [5, 1]];
const ROCK_TURN = (3 * 360) / TURN;

/** The ball's place and angle on every frame of a shake to the right. */
const ROCKING = (() => {
  const out = [];
  let x = 0;
  let angle = 0;
  for (const [frames, way] of ROCK) {
    let part = 0; // 0xB0 / 256 of a pixel at a time, a whole pixel when it has one
    for (let i = 0; i < frames; i++) {
      if (part > 0xFF) {
        x += way;
        part &= 0xFF;
      } else part += 0xB0;
      angle += way * ROCK_TURN;
      out.push({ x, angle });
    }
  }
  return out;
})();

export const SHAKE_FRAMES = REST_FRAMES + ROCKING.length;
export const SHAKE_SOUNDS = Object.freeze({ [REST_FRAMES]: 'ball_shake' });

/** The `n`th shake (0 first): they start to the right and to the left in turns. */
export function shake(f, n = 0) {
  const at = ROCKING[Math.min(f - REST_FRAMES, ROCKING.length - 1)];
  if (!at || f >= SHAKE_FRAMES) return { x: 0, angle: 0 };
  const way = n % 2 ? -1 : 1;
  return { x: way * at.x, angle: way * at.angle };
}

// ─── Breaking out ───────────────────────────────────────────────────────────

const EMERGE_FRAMES = 12;
export const BREAK_OUT_FRAMES = REST_FRAMES + 2 * FADE;
export const BREAK_OUT_SOUNDS = Object.freeze({ [REST_FRAMES]: 'ball_open' });
/** The frame of a break-out the ball opens on. */
export const BREAK_OUT_AT = REST_FRAMES;

/** The Pokémon bursts out: as `drawIn`, with `ball` null once it is gone. */
export function breakOut(f) {
  const t = f - REST_FRAMES;
  if (t < 0) return { ball: { y: REST_Y, frame: CLOSED }, mon: null, tint: 1, white: 0 };
  const grown = Math.min(t, EMERGE_FRAMES);
  return {
    ball: t < 2 * HINGE ? { y: REST_Y, frame: opening(t) } : null,
    mon: { scale: (0x28 + 0x12 * grown) / 256, y: grown === EMERGE_FRAMES ? 0 : (0x1000 - 288 * grown) / 256 },
    tint: clamp01(2 - t / FADE),
    white: flash(t),
  };
}

// ─── Caught ─────────────────────────────────────────────────────────────────

const CLICK_AT = 40;
const LIGHTEN_AT = 60;
const LIGHTEN_FRAMES = 24;
const STAR_FRAMES = 24;
const STARS = [[10, 2, -3], [15, 0, -4], [-10, 2, -4]];
const DARK = 6 / 16;

/** The frame the caught fanfare starts on, and the text with it. */
export const CAUGHT_FRAMES = 95;
/** Then the ball lies there until it fades away. */
const VANISH_AT = 315;
const VANISH_FRAMES = 32;
export const CAUGHT_END = VANISH_AT + VANISH_FRAMES;
export const CAUGHT_SOUNDS = Object.freeze({ [CLICK_AT]: 'ball_click' });
export const STAR_COUNT = STARS.length;

/**
 * The ball clicks shut and stars fly off it.
 * @returns {{dark: number, alpha: number, stars: ({x: number, y: number}|null)[]}} `dark`: how much black is in the
 *   ball, 0–1; the stars from the ball's middle
 */
export function caught(f) {
  const t = f - CLICK_AT;
  const flying = t >= 0 && t < STAR_FRAMES && t % 2 === 0; // they flicker, every other frame
  return {
    dark: t < 0 ? 0 : DARK * (1 - clamp01((f - LIGHTEN_AT) / LIGHTEN_FRAMES)),
    alpha: 1 - clamp01((f - VANISH_AT) / VANISH_FRAMES),
    stars: STARS.map(([x, y, arc]) => (flying
      ? { x: (x * t) / STAR_FRAMES, y: (y * t) / STAR_FRAMES + sin((t / STAR_FRAMES) * TURN / 2, arc) } : null)),
  };
}

// ─── Not caught ─────────────────────────────────────────────────────────────

const SPLAT_AT = 25;
const SPLAT_FRAMES = 8;
/** The hit's place and size as a trainer knocks the ball away. */
export const SPLAT = Object.freeze({ x: -4, y: -20, scale: 0xB0 / 256, alpha: 0.75 });
export const BLOCK_SOUNDS = Object.freeze({ [SPLAT_AT]: 'ball_block' });
export const splatShown = f => f >= SPLAT_AT && f < SPLAT_AT + SPLAT_FRAMES;
/** How far a knocked-away ball flies each frame, until it is off the screen. */
export const KNOCKED = Object.freeze({ x: -6.5, y: 8 });

const DODGE_AT = 16;
const DODGE_FRAMES = 16;
const DODGE_WAIT = 48;
export const DODGE_END = DODGE_AT + 2 * DODGE_FRAMES + DODGE_WAIT;
export const DODGE_SOUNDS = Object.freeze({ [DODGE_AT]: 'ball_dodge' });

/** Where a Pokémon that dodges is: aside in a dip, a wait, and back. */
export function dodge(f) {
  const out = clamp01((f - DODGE_AT) / DODGE_FRAMES);
  const back = clamp01((f - DODGE_AT - DODGE_FRAMES - DODGE_WAIT) / DODGE_FRAMES);
  return { x: 48 * (out - back), y: out < 1 ? sin(out * TURN / 2, 6) : 0 };
}

/** The dodged ball drops past it, `f` frames after the flight; null once it has hit the ground. */
export function missed(f) {
  const t = f / FLIGHT_FRAMES;
  const y = HIT_Y + 120 * t;
  return y >= REST_Y + 1 ? null : { x: -8 * t + sin(t * TURN / 2, 32), y };
}
