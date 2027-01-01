/**
 * The evolution animation, frame by frame at the GBA's 60 fps (pokefirered `src/evolution_scene.c`
 * Task_EvolutionScene, `src/evolution_graphics.c`). No Phaser: EvolutionScene draws it. Places are GBA pixels from the
 * Pokémon's middle.
 *
 * The backdrop goes black; the Pokémon turns white in a spiral of sparkles, over a burst of light; sparkles pour down;
 * the two shapes grow and shrink in turns, faster and faster; sparkles close in; a white flash, and the new one is there
 * in a spray of them.
 */

const TURN = 256;
const sin = (angle, amplitude) => amplitude * Math.sin(angle * 2 * Math.PI / TURN);
const cos = (angle, amplitude) => amplitude * Math.cos(angle * 2 * Math.PI / TURN);

/** The Pokémon's middle on the GBA's screen. */
const MID_Y = 64;

// ─── Fades ──────────────────────────────────────────────────────────────────

const FADE_STEPS = 8;
/** How far a palette fade has got `f` frames in, 0–1: 8 steps, `delay` frames held between them (UpdateNormalPaletteFade). */
export const fade = (f, delay) => Math.min(FADE_STEPS, Math.max(0, Math.floor(f / (delay + 2)))) / FADE_STEPS;
/** Frames a fade takes. */
const fadeFrames = delay => (FADE_STEPS + 1) * (delay + 2);

const DARKEN_DELAY = 4;
const WHITEN_DELAY = 10;
const FLASH_DELAY = 16;

// ─── The burst of light ─────────────────────────────────────────────────────

/** The burst's shades, black to light blue (transition.pal). */
export const BURST_SHADES = Object.freeze([
  [0, 0, 0], [16, 16, 16], [24, 32, 32], [41, 49, 49], [49, 65, 74], [65, 82, 90], [74, 98, 115], [90, 115, 131],
  [106, 131, 148], [115, 148, 172], [131, 164, 189], [139, 180, 213], [156, 197, 230], [172, 213, 255],
]);
const BRIGHTEST = BURST_SHADES.length - 1;
/** The burst's colour numbers in use, 1 to 13 from its rim to its middle. */
export const BURST_COLOURS = 13;

/**
 * The shade of colour number `c` in a palette (sBgAnim_PalIndexes): 0–12 the light grows out of the middle, 13–36 it
 * runs outwards in waves, 37–49 it goes out.
 */
export function burstShade(palette, c) {
  if (c < 1 || c > BURST_COLOURS) return 0;
  if (palette <= 12) return palette === 10 && c === 12 ? 0 : Math.max(0, c + palette - 12); // the original has this one hole
  if (palette >= 37) return Math.max(0, 50 - palette - c);
  const at = (c + palette - 12 - 1) % 24; // up to the brightest and back down
  return at < BRIGHTEST ? at + 1 : 2 * BRIGHTEST - 1 - at;
}

/** Palettes shown: from, up to, how many times over, frames held (sBgAnim_PaletteControl). */
const BURST_STAGES = [[0, 12, 1, 6], [13, 36, 5, 2], [13, 24, 1, 2], [37, 49, 1, 6]];
const BURST_WAIT = 20;

/** Each frame's palette from the burst's start: null before it shows and once it is out. */
const BURST_PALETTES = (() => {
  const out = Array(BURST_WAIT).fill(null);
  let shown = null;
  for (const [from, to, times, delay] of BURST_STAGES) {
    for (let n = 0; n < times; n++) {
      for (let p = from; p < to; p++) {
        for (let i = 0; i <= delay; i++) out.push(shown);
        shown = p;
        out.push(shown);
      }
    }
  }
  return out;
})();

/** Where the two layers are, `f` frames in: they circle, opposite each other. */
function burstShift(f) {
  const a = (f + 1) * 5;
  return { inner: { x: -cos(a, 4), y: -sin(a, 4) }, outer: { x: cos(a, 4), y: sin(a, 4) } };
}

// ─── Sparkles ───────────────────────────────────────────────────────────────

/** The 12 sizes of a sparkle (sEvolutionSparkleMatrixScales). */
const size = i => 256 / (0x3C0 - 0x40 * Math.max(0, Math.min(11, Math.floor(i))));

/** Each kind's step: moves the sparkle on by a frame and says where it is, or null once it is gone. */
const SPARKLES = {
  /** Up round the Pokémon, closing in. */
  spiral(s) {
    if (s.y <= 8) return null;
    s.y = 88 - Math.floor(s.t * s.t / 80);
    const dy = sin(s.angle, s.radius) / 4;
    const at = { x: cos(s.angle, s.radius), y: s.y - MID_Y + dy, behind: dy <= 0 };
    s.angle += 4;
    if (s.t & 1) s.radius--;
    s.t++;
    return { ...at, scale: size(s.radius / 4) };
  },
  /** Down over it, like a fountain. */
  pour(s) {
    if (s.y >= 88) return null;
    s.y = 8 + Math.floor(s.t * s.t / 5);
    const at = { x: cos(s.angle, s.radius), y: s.y - MID_Y + sin(s.angle, s.radius) / 4, behind: false, scale: size(5) };
    s.radius = sin(s.t * 4, 40) + 8;
    s.t++;
    return at;
  },
  /** In from all round. */
  closeIn(s) {
    if (s.radius <= 8) return null;
    const at = { x: cos(s.angle, s.radius), y: 56 - MID_Y + sin(s.angle, s.radius), behind: false, scale: 1 };
    s.radius -= s.speed;
    s.angle += 4;
    return at;
  },
  /** Up and out, and down past the Pokémon. */
  spray(s) {
    if ((s.t & 3) === 0) s.y++;
    if (s.angle >= 128) return null;
    const at = { x: Math.trunc(s.speed * s.t / 3), y: s.y - MID_Y - sin(s.angle, s.radius) };
    s.angle++;
    s.t++;
    // The original flickers one that is behind the Pokémon for longer than any is: only the front ones reach 112.
    return { ...at, behind: s.angle <= 64, scale: size(11 - Math.floor(s.angle * 12 / 128)) };
  },
};

// ─── The two shapes ─────────────────────────────────────────────────────────

const SMALL = 16;
const FULL = 256;
const LAST_SPEED = 128;

// ─── The animation ──────────────────────────────────────────────────────────

const SPIRAL_FRAMES = 64;
const SPIRAL_WAIT = 98;
const POUR_FRAMES = 97;
const CLOSE_IN_FRAMES = 49;
const FLASH_FROM = 32;

/** What each part does on its frame `f`; it returns the next part when it is over. */
const PARTS = {
  darken(a, f) {
    a.dark = fade(f, DARKEN_DELAY);
    return f >= fadeFrames(DARKEN_DELAY) ? 'spiral' : null;
  },
  spiral(a, f) {
    if (f < SPIRAL_FRAMES && f % 8 === 0) {
      for (let i = 0; i < 4; i++) a.add('spiral', { y: 88, radius: 48, angle: 2 * f + 64 * i });
    }
    return f >= SPIRAL_FRAMES + SPIRAL_WAIT ? 'pour' : null;
  },
  pour(a, f) {
    if (f < 6) for (let i = 0; i < 9; i++) a.add('pour', { y: 8, radius: 8, angle: 16 * i });
    return f >= POUR_FRAMES ? 'shapes' : null;
  },
  shapes(a, f) {
    if (f === 0) { a.speed = 8; a.growing = 'from'; a.turned = true; a.white = 1; a.sizes = { from: FULL, to: SMALL }; }
    if (a.turned) {
      if (a.speed === LAST_SPEED) return 'closeIn';
      a.speed += 2;
      a.growing = a.growing === 'from' ? 'to' : 'from';
      a.turned = false;
      return null;
    }
    const shrinking = a.growing === 'from' ? 'to' : 'from';
    a.sizes[a.growing] = Math.min(FULL, a.sizes[a.growing] + a.speed);
    a.sizes[shrinking] = Math.max(SMALL, a.sizes[shrinking] - a.speed);
    a.turned = a.sizes[a.growing] === FULL && a.sizes[shrinking] === SMALL;
    return null;
  },
  closeIn(a, f) {
    if (f === 0) a.sizes = { from: 0, to: FULL };
    if (f === 0 || f === 32) for (let i = 0; i < 16; i++) a.add('closeIn', { radius: 120, angle: 16 * i, speed: f ? 8 : 4 });
    return f >= CLOSE_IN_FRAMES ? 'spray' : null;
  },
  spray(a, f) {
    if (f === 0) { a.white = 0; a.burstOut = true; }
    a.flash = 1 - fade(f - FLASH_FROM, FLASH_DELAY);
    const n = f === 0 ? 8 : f < 50 && f !== FLASH_FROM ? 1 : 0;
    for (let i = 0; i < n; i++) {
      a.add('spray', { y: 56, angle: 0, speed: 3 - Math.floor(a.random() * 7), radius: 48 + Math.floor(a.random() * 64) });
    }
    return f >= FLASH_FROM + fadeFrames(FLASH_DELAY) ? 'done' : null;
  },
  done: () => null,
};

/** The parts the evolution can still be stopped in. */
const STOPPABLE = ['darken', 'spiral', 'pour', 'shapes'];

/** One run of the animation. `step()` moves it on by a frame; the rest says how the screen looks. */
export default class EvolutionFrames {
  /** @param {() => number} [random] 0 to 1; only the last sparkles use it */
  constructor(random = Math.random) {
    this.random = random;
    this.part = 'darken';
    this.partFrame = 0;
    this.lightFrame = 0;
    /** How black the backdrop is, how white the shapes are, and the flash over it all: 0–1. */
    this.dark = 0;
    this.white = 0;
    this.flash = 0;
    this.sizes = { from: FULL, to: 0 };
    this.live = [];
    /** Where the sparkles are: `{x, y, scale, behind}`, `behind` the Pokémon. */
    this.sparkles = [];
    this.burstOut = false;
  }

  add(kind, at) {
    this.live.push({ kind, t: 0, ...at });
  }

  step() {
    this.sparkles = [];
    this.live = this.live.filter((s) => {
      const at = SPARKLES[s.kind](s);
      if (at) this.sparkles.push(at);
      return at;
    });
    if (this.part === 'done') return;
    if (this.part !== 'darken') {
      // The burst, and the old Pokémon turning white, start with the spiral and run on through the next parts.
      if (['spiral', 'pour'].includes(this.part)) this.white = fade(this.lightFrame, WHITEN_DELAY);
      this.lightFrame++;
    }
    const next = PARTS[this.part](this, this.partFrame++);
    if (next) { this.part = next; this.partFrame = 0; }
  }

  /** The new Pokémon is out and the flash is over. */
  get done() { return this.part === 'done'; }
  get canStop() { return STOPPABLE.includes(this.part); }

  /** How big each Pokémon is, 0–1: 0 isn't there. */
  get scale() { return { from: this.sizes.from / FULL, to: this.sizes.to / FULL }; }

  /** The burst: its palette (`burstShade`) and where its two layers are, or null while there is none. */
  get burst() {
    const palette = this.burstOut || !this.lightFrame ? null : BURST_PALETTES[this.lightFrame - 1] ?? null;
    return palette === null ? null : { palette, ...burstShift(this.lightFrame) };
  }
}
