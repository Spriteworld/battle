/**
 * Pure descriptors for the field effects (`WeatherView`, `SideEffectsView`): each weather's tint and particles,
 * the tiny particle textures (as Graphics commands), and where a side's screens, Safeguard glow, Mist and Spikes
 * go. Nothing here touches Phaser, so it is all unit-tested.
 */

// ─── Particle textures ──────────────────────────────────────────────────────

/**
 * Particle textures, drawn once per game with Graphics and `generateTexture`: `[method, ...args]` commands.
 *
 * @type {Record<string, {width: number, height: number, draw: Array<Array<string|number>>}>}
 */
export const FX_TEXTURES = {
  'fx-rain': { width: 1, height: 7, draw: [['fillStyle', 0xd0e0ff, 0.5], ['fillRect', 0, 0, 1, 3],
    ['fillStyle', 0xe8f0ff, 1], ['fillRect', 0, 3, 1, 4]] },
  'fx-hail': { width: 3, height: 3, draw: [['fillStyle', 0xc8e8f8, 1], ['fillRect', 0, 0, 3, 3],
    ['fillStyle', 0xffffff, 1], ['fillRect', 0, 0, 2, 1], ['fillRect', 0, 1, 1, 1]] },
  'fx-snow': { width: 3, height: 3, draw: [['fillStyle', 0xffffff, 1], ['fillRect', 1, 0, 1, 3],
    ['fillRect', 0, 1, 3, 1]] },
  'fx-sand': { width: 2, height: 1, draw: [['fillStyle', 0xe0c088, 1], ['fillRect', 0, 0, 2, 1]] },
  'fx-glint': { width: 5, height: 5, draw: [['fillStyle', 0xfff0b0, 0.6], ['fillRect', 2, 0, 1, 5],
    ['fillRect', 0, 2, 5, 1], ['fillStyle', 0xffffff, 1], ['fillRect', 2, 2, 1, 1]] },
  'fx-fog': { width: 16, height: 16, draw: [['fillStyle', 0xffffff, 0.25], ['fillCircle', 8, 8, 8],
    ['fillStyle', 0xffffff, 0.35], ['fillCircle', 8, 8, 5]] },
  'fx-wind': { width: 14, height: 1, draw: [['fillStyle', 0xffffff, 0.4], ['fillRect', 0, 0, 4, 1],
    ['fillStyle', 0xffffff, 1], ['fillRect', 4, 0, 10, 1]] },
  'fx-mist': { width: 8, height: 8, draw: [['fillStyle', 0xffffff, 0.3], ['fillCircle', 4, 4, 4],
    ['fillStyle', 0xffffff, 0.5], ['fillCircle', 4, 4, 2]] },
};

// ─── Weather ────────────────────────────────────────────────────────────────

/**
 * Each weather's look: a screen tint and a particle stream. `from` says where the particles start (`top`: a line
 * above the screen; `left`: a column left of it; `area`: anywhere on it), `rate` how often (ms) and `count` how many.
 */
export const WEATHER_FX = {
  RAIN: { tint: { color: 0x2040a0, alpha: 0.18 }, particles: { texture: 'fx-rain', from: 'top', rate: 25, count: 2,
    speedX: [-70, -50], speedY: [320, 380], lifespan: 900, alpha: [0.8, 0.8], rotate: 10 } },
  HEAVY_RAIN: { tint: { color: 0x183080, alpha: 0.26 }, particles: { texture: 'fx-rain', from: 'top', rate: 12,
    count: 3, speedX: [-110, -80], speedY: [400, 460], lifespan: 800, alpha: [0.9, 0.9], rotate: 14 } },
  SUN: { tint: { color: 0xf8a030, alpha: 0.16 }, particles: { texture: 'fx-glint', from: 'area', rate: 260, count: 1,
    speedX: [-4, 4], speedY: [-14, -6], lifespan: 1600, alpha: [0.9, 0], add: true } },
  HARSH_SUN: { tint: { color: 0xf88020, alpha: 0.24 }, particles: { texture: 'fx-glint', from: 'area', rate: 110,
    count: 1, speedX: [-6, 6], speedY: [-24, -10], lifespan: 1400, alpha: [1, 0], add: true } },
  SANDSTORM: { tint: { color: 0xa08040, alpha: 0.22 }, particles: { texture: 'fx-sand', from: 'left', rate: 12,
    count: 3, speedX: [260, 360], speedY: [10, 50], lifespan: 1600, alpha: [0.9, 0.5] } },
  HAIL: { tint: { color: 0xd8f0f8, alpha: 0.2 }, particles: { texture: 'fx-hail', from: 'top', rate: 55, count: 1,
    speedX: [-50, -30], speedY: [220, 280], lifespan: 1200, alpha: [1, 1] } },
  SNOW: { tint: { color: 0xd8f0f8, alpha: 0.2 }, particles: { texture: 'fx-snow', from: 'top', rate: 70, count: 1,
    speedX: [-18, 12], speedY: [28, 52], lifespan: 6000, alpha: [1, 0.6] } },
  FOG: { tint: { color: 0xc0c0c0, alpha: 0.3 }, particles: { texture: 'fx-fog', from: 'area', rate: 350, count: 1,
    speedX: [4, 14], speedY: [-2, 2], lifespan: 7000, alpha: [0, 0.35], scale: [2, 4] } },
  LIGHT_FOG: { tint: { color: 0xc0c0c0, alpha: 0.14 }, particles: { texture: 'fx-fog', from: 'area', rate: 700, count: 1,
    speedX: [4, 14], speedY: [-2, 2], lifespan: 7000, alpha: [0, 0.25], scale: [2, 4] } },
  WIND: { tint: null, particles: { texture: 'fx-wind', from: 'left', rate: 320, count: 1,
    speedX: [240, 340], speedY: [-6, 6], lifespan: 1900, alpha: [0.5, 0] } },
  ASH: { tint: { color: 0x504848, alpha: 0.24 }, particles: { texture: 'fx-snow', from: 'top', rate: 90, count: 1,
    speedX: [-24, 4], speedY: [24, 44], lifespan: 6500, alpha: [0.75, 0.4] } },
  STRONG_WINDS: { tint: null, particles: { texture: 'fx-wind', from: 'left', rate: 140, count: 1,
    speedX: [380, 480], speedY: [-6, 6], lifespan: 1400, alpha: [0.6, 0] } },
};

/**
 * Phaser particle-emitter config for a weather on a screen this size, or `null` (no weather, or none drawn).
 *
 * @param {string|null} weather a data WEATHER key
 * @param {{width: number, height: number}} screen
 * @param {{speed?: number, blendAdd?: number}} [opts] `blendAdd`: Phaser's ADD blend mode value
 * @returns {object|null}
 */
export function weatherEmitter(weather, screen, { blendAdd = 1 } = {}) {
  const p = WEATHER_FX[weather]?.particles;
  if (!p) return null;
  const { width: W, height: H } = screen;
  const at = {
    top: { x: { min: -20, max: W + 40 }, y: { min: -10, max: -2 } },
    left: { x: { min: -16, max: -2 }, y: { min: -10, max: H } },
    area: { x: { min: 0, max: W }, y: { min: 0, max: H } },
  }[p.from];
  const range = ([min, max]) => ({ min, max });
  return {
    ...at,
    speedX: range(p.speedX),
    speedY: range(p.speedY),
    lifespan: p.lifespan,
    frequency: p.rate,
    quantity: p.count,
    alpha: { start: p.alpha[0], end: p.alpha[1] },
    ...(p.scale ? { scale: range(p.scale) } : {}),
    ...(p.rotate ? { rotate: p.rotate } : {}),
    ...(p.add ? { blendMode: blendAdd } : {}),
  };
}

// ─── Side effects ───────────────────────────────────────────────────────────

/** Side conditions drawn as a screen in front of the side's Pokémon, back to front. */
export const BARRIERS = ['LIGHT_SCREEN', 'REFLECT'];
/** Gen 1's screens and Mist are the user's own (battler tags), drawn around that one Pokémon. */
export const BATTLER_BARRIERS = { LIGHT_SCREEN_GEN1: 'LIGHT_SCREEN', REFLECT_GEN1: 'REFLECT', MIST_GEN1: 'MIST' };

/**
 * A rough body box for a sprite spot (sprites stand on their spot): what a Gen 1 screen wraps.
 *
 * @param {{x: number, y: number, scale: number}} spot
 */
export function battlerRect(spot) {
  const s = spot.scale ?? 1;
  return { x: Math.round(spot.x - 24 * s), y: Math.round(spot.y - 52 * s), width: Math.round(48 * s),
    height: Math.round(52 * s) };
}

/**
 * The box around one side's Pokémon: where its screens stand, its Safeguard glow sits and its Mist drifts.
 *
 * @param {object} layout a `battleLayout`
 * @param {number} side
 * @returns {{x: number, y: number, width: number, height: number}|null}
 */
export function sideRect(layout, side) {
  const spots = Object.values(layout.battlers).filter(b => b.side === side);
  if (!spots.length) return null;
  const rects = spots.map(battlerRect);
  const x = Math.min(...rects.map(r => r.x)) - 4;
  const y = Math.min(...rects.map(r => r.y)) - 4;
  const right = Math.max(...rects.map(r => r.x + r.width)) + 4;
  const bottom = Math.max(...rects.map(r => r.y + r.height)) + 2;
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Where each screen on a side is drawn: one panel per screen up, each later one a step forward (lower and
 * towards the middle of the field), so two screens read as two layers.
 *
 * @param {{x: number, y: number, width: number, height: number}} rect `sideRect`
 * @param {string[]} keys the screens up, in `BARRIERS` order
 * @param {number} side
 */
export function barrierPanels(rect, keys, side) {
  const step = side === 1 ? { x: -4, y: 3 } : { x: 4, y: -3 };
  return keys.map((key, i) => ({ key, x: rect.x + step.x * i, y: rect.y + step.y * i, width: rect.width,
    height: rect.height }));
}

/**
 * Spikes on the ground in front of a side's Pokémon: three a layer, spread across the box's foot, each layer a
 * row a little further forward.
 *
 * @param {{x: number, y: number, width: number, height: number}} rect
 * @param {number} layers 1–3
 * @param {number} [maxY] the lowest a spike may stand (the player's foot is just above the message box)
 * @returns {{x: number, y: number, size: number}[]} each spike's bottom centre
 */
export function spikePoints(rect, layers, maxY = Infinity) {
  const out = [];
  const n = Math.max(0, Math.min(3, layers | 0));
  const foot = rect.y + rect.height;
  for (let layer = 0; layer < n; layer++) {
    for (let i = 0; i < 3; i++) {
      const t = (i + 0.5 + (layer % 2 ? 0.5 : 0) - (layer === 2 ? 0.25 : 0)) / 3.5;
      const y = Math.min(foot + 2 + layer * 3, maxY - (n - 1 - layer) * 3);
      out.push({ x: Math.round(rect.x + 6 + t * (rect.width - 12)), y, size: 4 });
    }
  }
  return out;
}
