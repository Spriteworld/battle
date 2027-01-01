import {
  BALLS, CLOSED, OPEN, HIT_Y, REST_Y, FLIGHT_FRAMES, DRAW_IN_FRAMES, DRAW_IN_SOUNDS, SHAKE_FRAMES, BREAK_OUT_AT, BREAK_OUT_FRAMES,
  CAUGHT_END, DODGE_END, SPRAY_FRAMES,
  spray, sprayCount, flight, drawIn, shake, breakOut, caught, dodge, missed, splatShown,
} from './ballFrames.js';

const frames = n => Array.from({ length: n + 1 }, (_, f) => f);

describe('ballFrames', () => {
  test('the throw rises 40 px over the line and lands on it', () => {
    expect(flight(0)).toEqual({ t: 0, lift: 0 });
    expect(flight(FLIGHT_FRAMES / 2).lift).toBeCloseTo(40);
    expect(flight(FLIGHT_FRAMES).t).toBe(1);
    expect(flight(FLIGHT_FRAMES).lift).toBeCloseTo(0);
  });

  test('drawn in: the Pokémon shrinks up into the open ball, which shuts, drops and comes to rest', () => {
    expect(drawIn(0)).toMatchObject({ ball: { y: HIT_Y }, mon: { scale: 1, y: 0 }, tint: 0, white: 0 });
    const sizes = frames(38).map(f => drawIn(f).mon.scale);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(drawIn(38)).toMatchObject({ ball: { frame: OPEN }, mon: { y: HIT_Y }, tint: 1 });
    expect(drawIn(39).mon).toBeNull();
    expect(drawIn(DRAW_IN_FRAMES)).toMatchObject({ ball: { y: REST_Y, frame: CLOSED }, mon: null, white: 0 });
  });

  test('the ball lands four times, each bounce lower and on its sound', () => {
    const landings = Object.keys(DRAW_IN_SOUNDS).filter(f => /bounce/.test(DRAW_IN_SOUNDS[f])).map(Number);
    expect(landings).toHaveLength(4);
    const peaks = landings.slice(0, 3).map((f, i) => Math.min(...frames(landings[i + 1] - f).map(n => drawIn(f + n).ball.y)));
    for (const f of landings) expect(REST_Y - drawIn(f).ball.y).toBeLessThan(6);
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
    expect(peaks.at(-1)).toBeLessThan(REST_Y);
  });

  test('a shake goes one way, then the other, and ends where it began; the next starts the other way', () => {
    const first = frames(SHAKE_FRAMES).map(f => shake(f, 0));
    expect(Math.max(...first.map(s => s.x))).toBeGreaterThan(1);
    expect(Math.min(...first.map(s => s.x))).toBeLessThan(0);
    expect(first.at(-2).x).toBe(0);
    expect(first.at(-1)).toEqual({ x: 0, angle: 0 });
    expect(shake(40, 1).angle).toBe(-shake(40, 0).angle);
  });

  test('breaking out: nothing until the ball opens, then the Pokémon at full size and the ball gone', () => {
    expect(breakOut(BREAK_OUT_AT - 1)).toMatchObject({ ball: { frame: CLOSED }, mon: null });
    expect(breakOut(BREAK_OUT_AT).mon.scale).toBeLessThan(0.2);
    expect(breakOut(BREAK_OUT_FRAMES)).toEqual({ ball: null, mon: { scale: 1, y: 0 }, tint: 0, white: 0 });
  });

  test('caught: the ball darkens with three stars, lightens, and fades away', () => {
    expect(caught(0)).toEqual({ dark: 0, alpha: 1, stars: [null, null, null] });
    expect(caught(42).dark).toBe(6 / 16);
    expect(caught(42).stars.every(Boolean)).toBe(true);
    expect(caught(43).stars.every(Boolean)).toBe(false);
    expect(caught(100)).toEqual({ dark: 0, alpha: 1, stars: [null, null, null] });
    expect(caught(CAUGHT_END).alpha).toBe(0);
  });

  test('a dodge ends where it began; the ball falls past; a hit shows for a moment', () => {
    expect(dodge(40)).toEqual({ x: 48, y: 0 });
    expect(dodge(DODGE_END)).toEqual({ x: 0, y: 0 });
    expect(missed(0)).toEqual({ x: 0, y: HIT_Y });
    expect(missed(20)).toBeNull();
    expect(frames(60).filter(splatShown)).toHaveLength(8);
  });

  test('every ball sprays particles from its middle, all gone in the end', () => {
    for (const name of Object.keys(BALLS)) {
      const all = frames(SPRAY_FRAMES).flatMap(f => spray(name, f)).filter(Boolean);
      expect(all.every(p => p.frame >= 0 && p.frame < 8 && Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      expect(spray(name, 0)[0]).toMatchObject({ x: 0, y: 0 });
      expect(spray(name, SPRAY_FRAMES)).toEqual(Array(sprayCount(name)).fill(null));
    }
    expect(spray('beast', 3)).toEqual(spray('poke', 3));
  });
});
