import HarnessSession, { FORCES } from './HarnessSession.js';
import { PRESETS } from './presets.js';
import { configFromSetup } from './HarnessApp.js';

const wild = (extra = {}) => ({
  generation: 3, seed: 1,
  player: { party: [{ species: 'bulbasaur', level: 20, moves: ['tackle', 'growl'] }] },
  enemy: { party: [{ species: 'pidgey', level: 5, moves: ['tackle'] }] },
  ...extra,
});

/** Answer every request with the first usable move / first replacement. */
function autoPlay(s, max = 200) {
  for (let i = 0; i < max && s.request.kind !== 'end'; i++) {
    const r = s.request;
    if (r.kind === 'switch') s.submit({ switches: r.slots.map((sl, k) => ({ slot: sl.slot, partyIndex: sl.options[k] })) });
    else if (r.kind === 'catch') s.submit({ catches: r.trainers.map(t => ({ owner: t.owner, item: t.balls[0].item })) });
    else if (r.kind === 'safari') s.submit({ type: 'ball' });
    else if (s.battle.ghostVeiled) s.submit({ type: 'run' }); // nobody can move
    else s.submit({ commands: r.slots.map(sl => ({ type: 'fight', slot: sl.slot, moveIndex: Math.max(0, sl.moves.findIndex(m => !m.disabled)) })) });
  }
  return s;
}

describe('HarnessSession', () => {
  test.each(PRESETS.map(p => [p.name, p]))('preset "%s" plays to the end', (_, p) => {
    const s = autoPlay(new HarnessSession(configFromSetup(p)));
    expect(s.request.kind).toBe('end');
  });

  test('starts at the first request', () => {
    const s = new HarnessSession(wild());
    expect(s.request.kind).toBe('commands');
    expect(s.messages()).toContain('Wild PIDGEY appeared!');
    expect(s.steps).toEqual([]);
  });

  test('forcing is recorded as a step and used by the next roll', () => {
    const s = new HarnessSession(wild());
    s.quickForce('miss');
    expect(s.pendingForces).toEqual([['accuracy', [0xffff]]]);
    s.submit({ commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
    expect(s.messages()).toContain("BULBASAUR's attack missed!");
    expect(s.steps).toEqual([{ force: 'accuracy', values: [0xffff] }, { response: { commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] } }]);
  });

  test('the damage roll force follows the generation', () => {
    const gen = { maxRoll: FORCES.find(f => f.id === 'maxRoll') };
    expect(gen.maxRoll.values(1)).toEqual([255]);
    expect(gen.maxRoll.values(3)).toEqual([0]);
  });

  test('an invalid response throws and records nothing', () => {
    const s = new HarnessSession(wild());
    expect(() => s.submit({ commands: [{ type: 'fight', slot: 0, moveIndex: 9 }] })).toThrow();
    expect(s.steps).toEqual([]);
    expect(s.request.kind).toBe('commands');
  });

  test('bad force values are refused', () => {
    const s = new HarnessSession(wild());
    expect(() => s.force('accuracy')).toThrow();
    expect(() => s.force('accuracy', NaN)).toThrow();
    expect(() => s.quickForce('nope')).toThrow();
  });

  test('the escape and catch forces follow the generation', () => {
    const values = (id, gen) => FORCES.find(f => f.id === id).values(gen);
    expect([values('escape', 3), values('noEscape', 3)]).toEqual([[0], [255]]);
    expect([values('catch', 1), values('catch', 2), values('catch', 3)]).toEqual([[0, 0], [0], [0, 0, 0, 0]]);
    expect([values('noCatch', 2), values('noCatch', 3)]).toEqual([[255, 255], [0xffff]]);
    expect(values('criticalCatch', 3)).toEqual([0]);
    for (const id of ['hit', 'miss', 'crit', 'noCrit', 'minRoll', 'effect', 'noEffect']) {
      expect(values(id, 3)).toEqual([expect.any(Number)]);
    }
  });

  test('a saved clearForces step replays; an unknown step is refused', () => {
    const s = new HarnessSession(wild(), [{ force: 'accuracy', values: [0xffff] }, { clearForces: true }]);
    expect(s.pendingForces).toEqual([]);
    expect(() => new HarnessSession(wild(), [{ dance: true }])).toThrow('Unknown harness step');
  });

  test('clearForces drops queued values', () => {
    const s = new HarnessSession(wild());
    s.quickForce('crit').quickForce('hit').clearForces();
    expect(s.pendingForces).toEqual([]);
  });

  test('undo takes back the last response and the forcing after it', () => {
    const s = new HarnessSession(wild());
    const cmd = { commands: [{ type: 'fight', slot: 0, moveIndex: 1 }] };
    s.submit(cmd);
    const after1 = s.events.length;
    s.submit(cmd);
    s.quickForce('crit');
    expect(s.undo()).toBe(true);
    expect(s.steps).toEqual([{ response: cmd }]);
    expect(s.events.length).toBe(after1);
    expect(s.pendingForces).toEqual([]);
    expect(s.undo()).toBe(true);
    expect(s.undo()).toBe(false);
    expect(s.battle.turn).toBe(1);
  });

  test('a replay rebuilds the identical event log, forced rolls included', () => {
    const s = new HarnessSession(wild({ seed: 99 }));
    s.quickForce('crit').quickForce('maxRoll');
    s.submit({ commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
    s.quickForce('miss');
    autoPlay(s);
    const copy = HarnessSession.fromReplay(JSON.stringify(s.toReplay()));
    expect(copy.events).toEqual(s.events);
    expect(copy.request).toEqual(s.request);
  });

  test('fromReplay rejects anything that is not a replay', () => {
    expect(() => HarnessSession.fromReplay({ config: {} })).toThrow(/replay/);
    expect(() => HarnessSession.fromReplay('{"version":1}')).toThrow(/replay/);
  });

  test('restart drops every step', () => {
    const s = new HarnessSession(wild());
    s.submit({ commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
    s.restart();
    expect(s.steps).toEqual([]);
    expect(s.battle.turn).toBe(1);
  });
});
