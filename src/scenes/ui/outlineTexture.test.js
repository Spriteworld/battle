import { outlineOffsets, outlineKey, outlinedTexture, OUTLINE_RADIUS, scaledRadius, inkCentre, inkBox, placeIconOnInk } from './outlineTexture.js';

/** A 2D context that records its draws. */
const fakeContext = () => ({ draws: [], fills: [], drawImage(img, x, y) { this.draws.push({ img, x, y }); },
  fillRect(...a) { this.fills.push({ style: this.fillStyle, op: this.globalCompositeOperation, a }); } });

/** Textures with `loaded` keys and a `createCanvas` that records what it made. */
function fakeTextures(loaded = ['type-dark']) {
  const made = new Map();
  const source = { width: 128, height: 128 };
  return {
    made,
    exists: key => loaded.includes(key) || made.has(key),
    get: () => ({ getSourceImage: () => source }),
    createCanvas(key, w, h) {
      const ctx = fakeContext();
      const canvas = { key, w, h, ctx, refreshed: 0, filter: null, getContext: () => ctx,
        refresh() { this.refreshed += 1; return this; }, setFilter(f) { this.filter = f; return this; } };
      made.set(key, canvas);
      return canvas;
    },
    source,
  };
}

describe('outlineOffsets', () => {
  test('reaches the radius in every direction, never the centre, without repeats', () => {
    const offs = outlineOffsets(12);
    const ids = offs.map(o => `${o.x},${o.y}`);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('0,0');
    for (const id of ['12,0', '-12,0', '0,12', '0,-12']) expect(ids).toContain(id);
    expect(Math.max(...offs.map(o => Math.hypot(o.x, o.y)))).toBeLessThanOrEqual(12.5);
  });

  test('fills in towards the centre so thin shapes get no gaps', () => {
    expect(outlineOffsets(12).some(o => Math.hypot(o.x, o.y) < 6)).toBe(true);
    expect(outlineOffsets(1).length).toBeGreaterThanOrEqual(4);
  });
});

describe('scaledRadius', () => {
  test('is the radius on a 128-texel icon, and scales with the texture', () => {
    expect(scaledRadius(12, 128, 128)).toBe(12);
    expect(scaledRadius(12, 256, 256)).toBe(24);
    expect(scaledRadius(12, 24, 24)).toBe(2);
    expect(scaledRadius(8, 32, 16)).toBe(2);
  });

  test('is at least one texel', () => {
    expect(scaledRadius(12, 4, 4)).toBe(1);
  });
});

describe('outlinedTexture', () => {
  const realDocument = global.document;
  afterEach(() => { global.document = realDocument; });

  test('gives back the original key where no canvas can be made (Jest, a missing texture)', () => {
    const textures = fakeTextures();
    delete textures.createCanvas;
    expect(outlinedTexture({ textures }, 'type-dark')).toBe('type-dark');
    global.document = { createElement: () => ({ getContext: fakeContext }) };
    expect(outlinedTexture({ textures: fakeTextures() }, 'type-ghost')).toBe('type-ghost');
  });

  test('stamps a coloured silhouette round the image once, then reuses it', () => {
    const silhouette = { getContext: () => silhouette.ctx, ctx: fakeContext() };
    global.document = { createElement: () => silhouette };
    const textures = fakeTextures();
    const key = outlinedTexture({ textures }, 'type-dark');
    expect(key).toBe(outlineKey('type-dark', OUTLINE_RADIUS));
    expect(key).toBe('type-dark-outline-12');
    // The silhouette: the image, then white kept only where it is.
    expect(silhouette.ctx.draws[0].img).toBe(textures.source);
    expect(silhouette.ctx.fills[0]).toMatchObject({ style: '#ffffff', op: 'source-in' });
    // The copy: the silhouette at each offset, the image last, on top.
    const canvas = textures.made.get(key);
    const draws = canvas.ctx.draws;
    expect(draws).toHaveLength(outlineOffsets(OUTLINE_RADIUS).length + 1);
    expect(draws.slice(0, -1).every(d => d.img === silhouette)).toBe(true);
    expect(draws.at(-1)).toEqual({ img: textures.source, x: 0, y: 0 });
    expect([canvas.w, canvas.h, canvas.refreshed]).toEqual([128, 128, 1]);
    expect(canvas.filter).not.toBeNull();
    expect(outlinedTexture({ textures }, 'type-dark')).toBe(key);
    expect(textures.made.size).toBe(1);
  });

  test('scales the outline to a smaller copy of the icon, so it never covers the whole image', () => {
    const silhouette = { getContext: () => silhouette.ctx, ctx: fakeContext() };
    global.document = { createElement: () => silhouette };
    const textures = fakeTextures();
    Object.assign(textures.source, { width: 24, height: 24 }); // a host app's shrunk copy under the same key
    const canvas = textures.made.get(outlinedTexture({ textures }, 'type-dark'));
    const stamps = canvas.ctx.draws.slice(0, -1);
    expect(stamps).toHaveLength(outlineOffsets(scaledRadius(OUTLINE_RADIUS, 24, 24)).length);
    expect(Math.max(...stamps.map(d => Math.hypot(d.x, d.y)))).toBeLessThanOrEqual(2.5);
  });

  test('keys copies by radius and colour', () => {
    expect(outlineKey('type-fire', 8)).toBe('type-fire-outline-8');
    expect(outlineKey('type-fire', 8, '#000000')).toBe('type-fire-outline-8-000000');
  });
});

/** A `w`×`h` texture whose opaque texels are the rows `y0..y1` and columns `x0..x1` (sets a fake document). */
function inkScene({ w = 8, h = 8, x0, x1, y0, y1 }) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data[(y * w + x) * 4 + 3] = 255;
  const tex = { customData: {}, getSourceImage: () => ({ width: w, height: h }) };
  global.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) }) };
  return { textures: { exists: k => k === 'icon', get: () => tex }, tex };
}

describe('inkBox', () => {
  const realDocument = global.document;
  afterEach(() => { global.document = realDocument; });

  test('is the box round the opaque texels, as fractions of the size', () => {
    const scene = inkScene({ x0: 2, x1: 5, y0: 0, y1: 5 });
    expect(inkBox(scene, 'icon')).toEqual({ x: 0.25, y: 0, width: 0.5, height: 0.75 });
  });

  test('is the whole image with no canvas, no texture or nothing drawn', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    global.document = undefined;
    expect(inkBox({ textures: { exists: () => true, get: () => ({}) } }, 'icon')).toEqual(whole);
    expect(inkBox({ textures: { exists: () => false } }, 'icon')).toEqual(whole);
    expect(inkBox(inkScene({ x0: 1, x1: 0, y0: 1, y1: 0 }), 'icon')).toEqual(whole);
  });
});

describe('inkCentre', () => {
  const realDocument = global.document;
  afterEach(() => { global.document = realDocument; });

  test('is the middle of the opaque texels, as fractions of the size', () => {
    const scene = inkScene({ x0: 2, x1: 5, y0: 0, y1: 5 });
    expect(inkCentre(scene, 'icon')).toEqual({ x: 0.5, y: 0.375 });
  });

  test('is measured once per texture', () => {
    const scene = inkScene({ x0: 0, x1: 7, y0: 0, y1: 7 });
    const first = inkCentre(scene, 'icon');
    global.document = undefined;
    expect(inkCentre(scene, 'icon')).toBe(first);
  });

  test('is the box centre with no canvas or no texture', () => {
    global.document = undefined;
    expect(inkCentre({ textures: { exists: () => true, get: () => ({}) } }, 'icon')).toEqual({ x: 0.5, y: 0.5 });
    expect(inkCentre({ textures: { exists: () => false } }, 'icon')).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('placeIconOnInk', () => {
  const realDocument = global.document;
  afterEach(() => { global.document = realDocument; });

  const fakeImage = scene => ({ scene, setOrigin(x, y) { this.origin = [x, y]; return this; },
    setPosition(x, y) { this.pos = [x, y]; return this; }, setDisplaySize(w, h) { this.size = [w, h]; return this; } });

  test('moves art that sits high down by the origin, keeping the whole-pixel position', () => {
    const data = new Uint8ClampedArray(8 * 8 * 4);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) data[(y * 8 + x) * 4 + 3] = 255;
    global.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) }) };
    const tex = { customData: {}, getSourceImage: () => ({ width: 8, height: 8 }) };
    const img = placeIconOnInk(fakeImage({ textures: { exists: () => true, get: () => tex } }), 'icon', 3, 7, 8);
    expect(img.pos).toEqual([3, 7]);
    expect(img.size).toEqual([8, 8]);
    expect(img.origin).toEqual([0, -0.125]); // the art's middle (3 of 8) drawn at the box's middle (4 of 8)
  });

  test('is a plain top-left placement where the art can\'t be measured', () => {
    global.document = undefined;
    expect(placeIconOnInk(fakeImage({ textures: { exists: () => false } }), 'icon', 1, 2, 9).origin).toEqual([0, 0]);
  });
});
