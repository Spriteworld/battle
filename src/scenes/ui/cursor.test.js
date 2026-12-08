import { moveCursor, scrollTop } from './cursor.js';

describe('moveCursor', () => {
  const grid = { count: 4, columns: 2 };

  test('moves within a 2×2 grid and stops at the edges', () => {
    expect(moveCursor(0, 'right', grid)).toBe(1);
    expect(moveCursor(1, 'right', grid)).toBe(1);
    expect(moveCursor(0, 'down', grid)).toBe(2);
    expect(moveCursor(2, 'down', grid)).toBe(2);
    expect(moveCursor(3, 'left', grid)).toBe(2);
    expect(moveCursor(3, 'up', grid)).toBe(1);
  });

  test('skips cells that do not exist (three moves)', () => {
    expect(moveCursor(2, 'right', { count: 3, columns: 2 })).toBe(2);
    expect(moveCursor(1, 'down', { count: 3, columns: 2 })).toBe(1);
  });

  test('wraps a single column when asked', () => {
    expect(moveCursor(0, 'up', { count: 5, wrap: true })).toBe(4);
    expect(moveCursor(4, 'down', { count: 5, wrap: true })).toBe(0);
    expect(moveCursor(0, 'up', { count: 5 })).toBe(0);
  });

  test('is 0 for an empty menu', () => {
    expect(moveCursor(3, 'down', { count: 0 })).toBe(0);
  });
});

describe('scrollTop', () => {
  test('keeps the cursor inside the visible rows', () => {
    expect(scrollTop(2, 0, 5)).toBe(0);
    expect(scrollTop(6, 0, 5)).toBe(2);
    expect(scrollTop(1, 3, 5)).toBe(1);
  });
});
