import { isCancelPress, inRect } from './pointer.js';

describe('isCancelPress', () => {
  test('is the right button only', () => {
    expect(isCancelPress({ rightButtonDown: () => true })).toBe(true);
    expect(isCancelPress({ button: 2 })).toBe(true);
    expect(isCancelPress({ button: 0, rightButtonDown: () => false })).toBe(false);
    expect(isCancelPress(null)).toBe(false);
  });
});

describe('inRect', () => {
  test('includes the top-left edge, not the bottom-right', () => {
    const r = { x: 10, y: 20, width: 5, height: 4 };
    expect(inRect(r, 10, 20)).toBe(true);
    expect(inRect(r, 14, 23)).toBe(true);
    expect(inRect(r, 15, 23)).toBe(false);
    expect(inRect(r, 14, 24)).toBe(false);
    expect(inRect(null, 0, 0)).toBe(false);
  });
});
