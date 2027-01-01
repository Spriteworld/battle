import { planMoveAnims } from './moveAnimPlan.js';

const use = (moveId, targets = [1], battlerIndex = 0) => ({ type: 'move:use', battlerIndex, moveId, targets });
const hit = (moveId, target = 1, battlerIndex = 0) => ({ type: 'move:hit', battlerIndex, target, moveId });
const cues = events => [...planMoveAnims(events)];

describe('planMoveAnims', () => {
  test('a move that hits plays once, as it is used', () => {
    expect(cues([use(33), hit(33), { type: 'damage' }, { type: 'turn:end' }]))
      .toEqual([[0, { moveId: 33, charging: false, user: 0, targets: [1], gone: [] }]]);
  });

  test('a move on nobody plays on the user', () => {
    expect(cues([use(240, [])])[0][1].targets).toEqual([0]);
  });

  test.each(['move:fail', 'move:miss', 'move:no-effect', 'move:protected'])('%s on its only target: nothing plays', (type) => {
    expect(cues([use(33), { type, battlerIndex: 0, target: 1, moveId: 33 }])).toEqual([]);
  });

  test('a move that fails outright plays nothing', () => {
    expect(cues([use(33), { type: 'move:fail', battlerIndex: 0, moveId: 33, reason: 'noTarget' }])).toEqual([]);
  });

  test('a spread move plays on those it reaches', () => {
    expect(cues([use(89, [1, 2, 3]), hit(89, 1), { type: 'move:miss', target: 2 }, hit(89, 3)]).map(([i, c]) => [i, c.targets]))
      .toEqual([[0, [1, 3]]]);
  });

  test('a later move\'s miss is its own', () => {
    expect(cues([use(33), hit(33), use(10, [0], 1), { type: 'move:miss', target: 0 }]).map(([i]) => i)).toEqual([0]);
  });

  test('each further hit of a multi-hit move plays it again', () => {
    expect(cues([use(3), hit(3), hit(3), hit(3)]).map(([i]) => i)).toEqual([0, 2, 3]);
  });

  test('Explosion plays even when it reaches nobody', () => {
    expect(cues([use(153), { type: 'move:no-effect', target: 1 }]).map(([, c]) => c.targets)).toEqual([[1]]);
  });

  test('a charging turn plays the charging animation; other tags do not', () => {
    expect(cues([{ type: 'volatile:add', battlerIndex: 0, tag: 'CHARGING', moveId: 76 },
      { type: 'volatile:add', battlerIndex: 1, tag: 'CONFUSED' }]))
      .toEqual([[0, { moveId: 76, charging: true, user: 0, targets: [], gone: [] }]]);
  });

  test('a user off to Fly stays out of sight', () => {
    expect(cues([{ type: 'volatile:add', battlerIndex: 0, tag: 'CHARGING', moveId: 19 },
      { type: 'volatile:add', battlerIndex: 0, tag: 'SEMI_INVULNERABLE' }])[0][1].gone).toEqual([0]);
  });

  test('Future Sight: foreseen, then landing on a later turn, whoever used it', () => {
    expect(cues([use(248), { type: 'slot:add', effect: 'FUTURE_SIGHT' }])[0][1].charging).toBe(true);
    expect(cues([use(33), hit(33), { type: 'slot:remove' }, { type: 'message' }, hit(248, 1, null)])[1])
      .toEqual([4, { moveId: 248, charging: false, user: 1, targets: [1], gone: [] }]);
  });

  test('a bounced move plays from the one that sends it back', () => {
    expect(cues([use(92), { type: 'move:bounce', battlerIndex: 1, target: 0, moveId: 92 }]).map(([i, c]) => [i, c.user, c.targets]))
      .toEqual([[1, 1, [0]]]);
  });

  test('Roar\'s target stays gone; a binding move going on does not play again', () => {
    expect(cues([use(46), { type: 'switch:out', battlerIndex: 1, forced: true }])[0][1].gone).toEqual([1]);
    expect(cues([{ ...use(35), continued: true }, hit(35)])).toEqual([]);
  });
});
