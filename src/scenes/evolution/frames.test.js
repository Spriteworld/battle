import EvolutionFrames, { burstShade, fade } from './frames.js';

/** Run the animation; what `look` returns is kept for each frame. */
function play(look) {
  const frames = new EvolutionFrames(() => 0.5);
  const seen = [];
  while (!frames.done && seen.length < 2000) { frames.step(); seen.push(look(frames)); }
  return seen;
}

describe('fade', () => {
  test('8 steps, each held for the delay and two frames', () => {
    expect([0, 5, 6, 47, 48, 99].map(f => fade(f, 4))).toEqual([0, 0, 1 / 8, 7 / 8, 1, 1]);
  });
});

describe('burstShade', () => {
  test('rows of sBgAnim_PalIndexes', () => {
    const row = p => Array.from({ length: 16 }, (_, c) => burstShade(p, c));
    expect(row(0)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
    expect(row(10)).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 11, 0, 0]);
    expect(row(16)).toEqual([0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 12, 11, 10, 9, 0, 0]);
    expect(row(35)).toEqual([0, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 0]);
    expect(row(37)).toEqual([0, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0]);
  });
});

describe('EvolutionFrames', () => {
  test('the parts come in the original\'s order and it ends', () => {
    const parts = play(f => f.part);
    expect([...new Set(parts)]).toEqual(['darken', 'spiral', 'pour', 'shapes', 'closeIn', 'spray', 'done']);
    expect(parts.length).toBeGreaterThan(900);
    expect(parts.length).toBeLessThan(1000);
  });

  test('the shapes take turns, faster and faster, and the new one wins', () => {
    const big = play(f => (f.part === 'shapes' ? f.scale : null)).filter(Boolean);
    const turns = big.flatMap(({ from, to }, i) => (to === 1 && big[i - 1]?.to < 1 ? [i] : from === 1 && big[i - 1]?.from < 1 ? [i] : []));
    const gaps = turns.slice(1).map((t, i) => t - turns[i]);
    expect(gaps[0]).toBeGreaterThan(gaps.at(-1) * 5);
    expect(play(f => (f.part === 'closeIn' ? f.scale : null)).filter(Boolean).at(-1)).toEqual({ from: 0, to: 1 });
  });

  test('it can be stopped until the new shape has won', () => {
    const seen = play(f => [f.part, f.canStop]);
    expect(seen.filter(([, stop]) => stop).map(([part]) => part)).not.toContain('closeIn');
    expect(seen.find(([part]) => part === 'shapes')[1]).toBe(true);
    expect(seen.find(([part]) => part === 'closeIn')[1]).toBe(false);
  });

  test('sparkles stay near the Pokémon, some behind it and some in front', () => {
    const all = play(f => f.sparkles).flat();
    expect(all.every(s => Math.abs(s.x) <= 130 && Math.abs(s.y) <= 130 && s.scale > 0.2 && s.scale <= 1)).toBe(true);
    expect(new Set(all.map(s => s.behind)).size).toBe(2);
  });

  test('the burst of light is over when the flash comes', () => {
    const seen = play(f => [f.part, f.burst]);
    expect(seen.some(([part, burst]) => part === 'shapes' && burst)).toBe(true);
    expect(seen.some(([part, burst]) => part === 'spray' && burst)).toBe(false);
  });
});
