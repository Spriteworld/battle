/**
 * The move animations' data. PokeRogue's files (pagefaultgames/pokerogue, `battle-anims/*.json`) spell out every
 * field of every cel; ours (`battlescene/anims/data/*.json`, written by scripts/import-move-anims.mjs) hold the same
 * numbers as short arrays, about a sixth of the size. Pure.
 *
 * A file is a list of one animation, or two: `[used by the player's side, used by the enemy's]`.
 *
 * - `graphic`: its spritesheet in `anims/images/` (96×96 frames)
 * - `frames`: one list of cels per 50 ms frame; a cel is
 *   `[target, graphicFrame, x, y, zoomX, zoomY, angle, opacity, flags, blend, priority, focus, tone]`, trailing zeros
 *   left off
 * - `events`: by frame, `['s', sound, volume, pitch]` (no sound: the user's cry), `['b', image, x, y, opacity]` (a new
 *   background; no image: black) or `['u', x, y, opacity, duration]` (move and fade it)
 */

/** What a cel draws. */
export const CEL = { USER: 0, TARGET: 1, GRAPHIC: 2 };
/** What a cel's position is relative to. */
export const FOCUS = { TARGET: 1, USER: 2, USER_TARGET: 3, SCREEN: 4 };
const FLAG = { MIRROR: 1, VISIBLE: 2, LOCKED: 4 };

/** The animation file's name for a move (`will-o-wisp` → `will-o-wisp`, `Farfetch'd Slash` → `farfetchd-slash`). */
export function moveAnimName(moveName) {
  return String(moveName ?? '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Dig's hole under the user hangs off the target, at the distance PokeRogue's Pokémon stand from each other; ours stand
 * further apart, so it opened between them. The user's hop out of it goes towards the target, so an enemy's went down.
 * Dive has both on the user, and so does Dig here. Packed in, packed out.
 */
export function digAtUser(name, anims) {
  if (name !== 'dig') return anims;
  const own = c => (c[0] === CEL.USER && c[11] === FOCUS.USER_TARGET)
    || (c[0] === CEL.GRAPHIC && c[11] === FOCUS.TARGET && c[2] === 0);
  return anims.map(anim => ({
    ...anim,
    frames: anim.frames.map(cels => cels.map(c => (own(c) ? c.map((v, i) => (i === 11 ? FOCUS.USER : v)) : c))),
  }));
}

/** One PokeRogue animation file, packed. */
export function packAnim(json) {
  return [].concat(json).map(anim => ({
    graphic: anim.graphic || '',
    frames: anim.frames.map(cels => coverScreen(cels.map(packCel))),
    events: Object.fromEntries(Object.entries(anim.frameTimedEvents ?? {})
      .map(([frame, events]) => [frame, events.map(packEvent).filter(Boolean)]).filter(([, events]) => events.length)),
  }));
}

/** A graphic's frame is this wide and high; PokeRogue's screen, and where a cel's (0, 0) is on it. */
const TILE = 96;
const SCREEN = { width: 320, height: 180, x: 106, y: 116 };
/** How far a backdrop goes past the screen's edges. */
const BLEED = 2;

/**
 * Some animations tile a backdrop over the screen (Seismic Toss's stars), made for a screen of another shape: on
 * PokeRogue's it stops short of the sides and top. Stretch each row of tiles that does until it reaches them. Packed
 * cels in, packed cels out; the same ones when there is nothing to do.
 */
export function coverScreen(cels) {
  const rows = new Map();
  for (const cel of cels) {
    const [target = 0, , , y = 0, zoomX, zoomY, angle, , , , , focus] = cel;
    if (target !== CEL.GRAPHIC || focus !== FOCUS.SCREEN || zoomX !== 100 || zoomY !== 100 || angle) continue;
    const near = [...rows.keys()].find(at => Math.abs(at - y) <= 1) ?? y; // some are half a pixel out of line
    rows.set(near, [...(rows.get(near) ?? []), cel]);
  }
  const stretched = new Map();
  let tiled = 0;
  let above = null; // where the row above ends
  for (const [y, row] of [...rows].sort(([a], [b]) => a - b)) {
    const xs = [...new Set(row.map(c => c[2] ?? 0))].sort((a, b) => a - b);
    if (xs.length < 3 || xs.some((x, i) => i && x - xs[i - 1] !== TILE)) continue;
    tiled++;
    const left = xs[0] + SCREEN.x - TILE / 2;
    const right = left + xs.length * TILE;
    const top = y + SCREEN.y - TILE / 2;
    const to = { left: left > 0 ? -BLEED : left, right: right < SCREEN.width ? SCREEN.width + BLEED : right,
      top: top > 0 && top < TILE / 4 ? -BLEED : top };
    // Two rows lying over each other show a line as the backdrop fades.
    if (above != null && Math.abs(top - above) <= 2) to.top = above;
    above = top + TILE;
    if (to.left === left && to.right === right && to.top === top) continue;
    const kx = (to.right - to.left) / (right - left);
    const ky = (above - to.top) / TILE;
    const round = v => Math.round(v * 100) / 100;
    for (const cel of row) {
      const out = [...cel];
      out[2] = round(to.left + ((cel[2] ?? 0) + SCREEN.x - left) * kx - SCREEN.x);
      out[3] = round((to.top + above) / 2 - SCREEN.y);
      out[4] = round(100 * kx);
      out[5] = round(100 * ky);
      stretched.set(cel, out);
    }
  }
  // A single row is a picture across the screen (Catastropika's Pikachu), not a backdrop.
  return tiled > 1 && stretched.size ? cels.map(cel => stretched.get(cel) ?? cel) : cels;
}

function packCel(c) {
  const flags = (c.mirror ? FLAG.MIRROR : 0) | (c.visible ? FLAG.VISIBLE : 0) | (c.locked ? FLAG.LOCKED : 0);
  const tone = c.tone?.some(Boolean) ? c.tone : 0;
  const cel = [c.target, c.graphicFrame, c.x, c.y, c.zoomX, c.zoomY, c.angle, c.opacity, flags, c.blendType, c.priority,
    c.focus, tone].map(v => v || 0);
  while (cel.length && cel[cel.length - 1] === 0) cel.pop();
  return cel;
}

function packEvent(e) {
  switch (e.eventType) {
    case 'AnimTimedSoundEvent': return ['s', e.resourceName || '', e.volume, e.pitch];
    case 'AnimTimedAddBgEvent': return ['b', e.resourceName || '', e.bgX || 0, e.bgY || 0, e.opacity || 0];
    case 'AnimTimedUpdateBgEvent': return ['u', e.bgX ?? null, e.bgY ?? null, e.opacity ?? null, e.duration || 0];
    default: return null;
  }
}

/** A packed cel, spelled out. */
export function unpackCel([target = 0, graphicFrame = 0, x = 0, y = 0, zoomX = 0, zoomY = 0, angle = 0, opacity = 0,
  flags = 0, blend = 0, priority = 0, focus = 0, tone = 0]) {
  return { target, graphicFrame, x, y, zoomX, zoomY, angle, opacity, blend, priority, focus: focus || FOCUS.TARGET,
    tone: tone || null, mirror: !!(flags & FLAG.MIRROR), visible: !!(flags & FLAG.VISIBLE),
    locked: !!(flags & FLAG.LOCKED) };
}

/** Every image and sound an animation file uses: `{graphics, backgrounds, sounds}`, each name once. */
export function animAssets(anims = []) {
  const events = anims.flatMap(a => Object.values(a.events).flat());
  const named = kind => [...new Set(events.filter(e => e[0] === kind && e[1]).map(e => e[1]))];
  return { graphics: [...new Set(anims.map(a => a.graphic).filter(Boolean))], backgrounds: named('b'),
    sounds: named('s') };
}
