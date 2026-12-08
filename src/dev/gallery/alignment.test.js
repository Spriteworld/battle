import { ALIGN_TOLERANCE, alignmentReport, clusterRows } from './alignment.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** An item `height` px tall drawn on `centre`. */
const item = (label, centre, height = 10, region = 'card') => ({
  label, region, top: centre - height / 2, bottom: centre + height / 2, centre,
});

// ─── clusterRows ────────────────────────────────────────────────────────────

describe('clusterRows', () => {
  test('puts items that overlap vertically in one row and the rest in the next', () => {
    const rows = clusterRows([item('NAME', 20), item('icon', 21, 8), item('HP', 60), item('bar', 60.5, 4)]);
    expect(rows.map(r => r.items.map(i => i.label))).toEqual([['NAME', 'icon'], ['HP', 'bar']]);
  });

  test('keeps items in different windows apart even on the same line', () => {
    const rows = clusterRows([item('left', 20, 10, 'a'), item('right', 25, 10, 'b')]);
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.spread === 0)).toBe(true);
  });

  test('does not join items that only touch', () => {
    // 10–20 and 20–30 share an edge, not a pixel.
    expect(clusterRows([item('a', 15), item('b', 25)])).toHaveLength(2);
  });

  test('a row grows with each item, so a chain of overlaps is one row', () => {
    const rows = clusterRows([item('a', 10), item('b', 17), item('c', 24)]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ top: 5, bottom: 29, spread: 14 });
  });

  test('sorts by top first, whatever order the items come in', () => {
    const rows = clusterRows([item('low', 60), item('high', 20), item('high2', 21)]);
    expect(rows.map(r => r.items.length)).toEqual([2, 1]);
  });
});

// ─── alignmentReport ────────────────────────────────────────────────────────

describe('alignmentReport', () => {
  test('lists rows of more than one item and fails those spread wider than the tolerance', () => {
    const { rows, failures } = alignmentReport([
      item('NAME', 20), item('icon', 21, 8), // 1 px: within
      item('HP', 60), item('bar', 62.5, 4), // 2.5 px: out
      item('alone', 100),
    ]);
    expect(rows).toHaveLength(2);
    expect(failures.map(f => f.items.map(i => i.label))).toEqual([['HP', 'bar']]);
    expect(failures[0].spread).toBe(2.5);
  });

  test('takes a tolerance of exactly one canvas pixel as in line', () => {
    expect(ALIGN_TOLERANCE).toBe(1);
    expect(alignmentReport([item('a', 20), item('b', 21)]).failures).toEqual([]);
    expect(alignmentReport([item('a', 20), item('b', 21.01)]).failures).toHaveLength(1);
  });

  test('a custom tolerance', () => {
    expect(alignmentReport([item('a', 20), item('b', 23)], 3).failures).toEqual([]);
    expect(alignmentReport([item('a', 20), item('b', 21)], 0).failures).toHaveLength(1);
  });

  test('nothing to report for no items', () => {
    expect(alignmentReport([])).toEqual({ rows: [], failures: [] });
  });
});
