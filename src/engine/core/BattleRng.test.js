import BattleRng from './BattleRng.js';

describe('BattleRng', () => {
  test('same seed gives the same sequence', () => {
    const a = new BattleRng(7), b = new BattleRng(7);
    const seqA = Array.from({ length: 20 }, () => a.int(100));
    const seqB = Array.from({ length: 20 }, () => b.int(100));
    expect(seqA).toEqual(seqB);
  });

  test('streams are independent', () => {
    const a = new BattleRng(7), b = new BattleRng(7);
    b.int(10, 'x', 'ai'); b.int(10, 'x', 'ai');
    expect(a.int(1000)).toBe(b.int(1000));
  });

  test('forced values are used per label and do not advance the stream', () => {
    const a = new BattleRng(3), b = new BattleRng(3);
    a.force('crit', 0, 5);
    expect(a.int(16, 'crit')).toBe(0);
    expect(a.int(16, 'accuracy')).toBe(b.int(16, 'accuracy'));
    expect(a.int(16, 'crit')).toBe(5);
    expect(a.int(16, 'crit')).toBe(b.int(16, 'crit'));
  });

  test('port exposes int and chance for data/ mechanics', () => {
    const r = new BattleRng(1);
    r.force('acc', 10, 90);
    const p = r.port('acc');
    expect(p.chance(50)).toBe(true);
    expect(p.chance(50)).toBe(false);
  });
});
