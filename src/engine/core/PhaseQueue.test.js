import PhaseQueue from './PhaseQueue.js';
import Phase from './Phase.js';

class P extends Phase {
  constructor(name, onStart) { super(); this.name = name; this.onStart = onStart; }
}

/** Drain the queue, calling each phase's onStart(queue), and return the run order. */
function drain(q) {
  const order = [];
  for (let p = q.next(); p; p = q.next()) {
    order.push(p.name);
    p.onStart?.(q);
  }
  return order;
}

describe('PhaseQueue', () => {
  test('runs base-level phases in insertion order', () => {
    const q = new PhaseQueue();
    q.add(new P('a'), new P('b'), new P('c'));
    expect(drain(q)).toEqual(['a', 'b', 'c']);
  });

  test('runs children of a phase before its next sibling', () => {
    const q = new PhaseQueue();
    q.add(new P('turnStart', qq => qq.add(new P('moveA', q2 => q2.add(new P('faint'))), new P('moveB'))), new P('endTurn'));
    expect(drain(q)).toEqual(['turnStart', 'moveA', 'faint', 'moveB', 'endTurn']);
  });

  test('addFirst puts a child ahead of earlier children', () => {
    const q = new PhaseQueue();
    q.add(new P('a', qq => { qq.add(new P('x')); qq.addFirst(new P('first')); }), new P('b'));
    expect(drain(q)).toEqual(['a', 'first', 'x', 'b']);
  });

  test('addDeferred runs after everything already queued', () => {
    const q = new PhaseQueue();
    q.add(new P('a', qq => { qq.addDeferred(new P('deferred')); qq.add(new P('child')); }), new P('b'));
    expect(drain(q)).toEqual(['a', 'child', 'b', 'deferred']);
  });

  test('clear drops queued phases including nested levels', () => {
    const q = new PhaseQueue();
    q.add(new P('a', qq => { qq.add(new P('child')); qq.clear(); qq.add(new P('end')); }), new P('b'));
    expect(drain(q)).toEqual(['a', 'end']);
  });

  test('find, removeWhere and size see every level', () => {
    const q = new PhaseQueue();
    q.add(new P('a'), new P('b'));
    q.next();
    q.add(new P('c'));
    expect(q.size).toBe(2);
    expect(q.pending().map(p => p.name)).toEqual(['c', 'b']);
    expect(q.find(p => p.name === 'b').name).toBe('b');
    expect(q.removeWhere(p => p.name === 'b')).toBe(1);
    expect(drain(q)).toEqual(['c']);
  });
});
