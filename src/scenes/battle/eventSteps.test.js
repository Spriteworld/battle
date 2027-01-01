import { readFileSync } from 'fs';
import { join } from 'path';
import { EVENT_STEPS, stepsForEvent, ATTACK_DAMAGE_CAUSES } from './eventSteps.js';
import { createView, applyEvent, activeBattlers } from './viewState.js';
import { playPreset } from './playthrough.testUtil.js';

const DOCS = join(__dirname, '../../../docs/Events.md');
const DOCUMENTED = new Set([...readFileSync(DOCS, 'utf8').matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]));

const PRESETS = ['wild-gen3', 'trainer-gen3', 'double-gen3', 'triple-gen3', 'horde-gen3', 'boss-gen3', 'raid-gen3',
  'sextuple-gen3', 'catch-gen3', 'weather-rain', 'status-burn-toxic', 'volatile-seed-bind', 'wild-gen1', 'trainer-gen2'];

/** Play a preset, building steps and the view the way the scene does. */
function play(id, opts) {
  const view = createView();
  const steps = [];
  const { battle, events } = playPreset(id, {
    ...opts,
    onEvents: evs => {
      for (const e of evs) {
        steps.push(...stepsForEvent(e, view));
        applyEvent(view, e);
      }
    },
  });
  return { battle, events, steps, view };
}

describe('EVENT_STEPS', () => {
  test('every type documented in docs/Events.md has a step mapping', () => {
    const missing = [...DOCUMENTED].filter(t => !(t in EVENT_STEPS));
    expect(missing).toEqual([]);
  });

  test('maps only documented types', () => {
    expect(Object.keys(EVENT_STEPS).filter(t => !DOCUMENTED.has(t))).toEqual([]);
  });
});

describe('stepsForEvent', () => {
  test('an unknown type shows nothing', () => {
    expect(stepsForEvent({ type: 'future:thing' }, createView())).toEqual([]);
  });

  test('text steps keep the engine message order', () => {
    const { events, steps } = play('wild-gen3');
    const texts = events.filter(e => e.type === 'message').map(e => e.text);
    expect(steps.filter(s => s.kind === 'text').map(s => s.text)).toEqual(texts);
  });

  test('a wild foe appears without a ball, the player sends one out of a ball', () => {
    const { steps } = play('wild-gen3');
    const outs = steps.filter(s => s.kind === 'sendOut');
    expect(outs.find(s => s.side === 1).ball).toBe(false);
    expect(outs.find(s => s.side === 0).ball).toBe(true);
  });

  test('ability:show becomes an ability-bar step, a passive marked', () => {
    const { steps } = play('passives-gen3');
    const bars = steps.filter(s => s.kind === 'ability');
    expect(bars).toContainEqual(expect.objectContaining({ kind: 'ability', battlerIndex: 0, side: 0, name: 'GOLBAT', ability: 'INTIMIDATE', passive: true }));
    expect(bars.every(s => s.name)).toBe(true);
  });

  test('a trainer sends its Pokémon out of a ball', () => {
    const { steps } = play('trainer-gen3');
    expect(steps.filter(s => s.kind === 'sendOut' && s.side === 1).every(s => s.ball)).toBe(true);
  });

  test('HP steps tween from the HP the bar showed', () => {
    const { steps } = play('trainer-gen3');
    const last = {};
    for (const s of steps) {
      if (s.kind === 'sendOut') delete last[s.battlerIndex];
      if (s.kind !== 'hp') continue;
      if (last[s.battlerIndex] !== undefined) expect(s.from).toBe(last[s.battlerIndex]);
      last[s.battlerIndex] = s.to;
    }
    expect(steps.some(s => s.kind === 'hp' && s.to < s.from)).toBe(true);
  });

  test('EXP steps fill towards the next level', () => {
    const { steps } = play('wild-gen3');
    const exp = steps.filter(s => s.kind === 'exp');
    expect(exp.length).toBeGreaterThan(0);
    for (const s of exp) {
      expect(s.to).toBeGreaterThanOrEqual(s.from);
      expect(s.expNext).toBeGreaterThanOrEqual(s.expLevel);
    }
  });

  test('a catch throws, shakes and catches', () => {
    const { steps } = play('catch-gen3', { policy: { command: () => 'bag', bag: s => s.items.find(i => i.use === 'ball').item } });
    const kinds = steps.map(s => s.kind).filter(k => ['throw', 'shake', 'breakFree', 'caught'].includes(k));
    expect(kinds[0]).toBe('throw');
    expect(['caught', 'breakFree']).toContain(kinds.find(k => k === 'caught' || k === 'breakFree'));
  });

  test('the SILPH SCOPE unveils a ghost', () => {
    expect(stepsForEvent({ type: 'ghost:unveil', battlerIndex: 1 })).toEqual([{ kind: 'unveil', battlerIndex: 1 }]);
  });

  test('Safari Zone: bait and rocks are thrown, the Pokémon reacts, the ball count is the view\'s', () => {
    expect(stepsForEvent({ type: 'safari:throw', battlerIndex: 0, target: 1, thrown: 'bait' }))
      .toEqual([{ kind: 'safariThrow', thrown: 'bait', target: 1 }]);
    expect(stepsForEvent({ type: 'safari:reaction', battlerIndex: 1, reaction: 'eating' }))
      .toEqual([{ kind: 'safariReaction', battlerIndex: 1, reaction: 'eating' }]);
    expect(stepsForEvent({ type: 'safari:balls', balls: 29 })).toEqual([]);
  });

  test('the last step is the end of the battle', () => {
    const { steps, battle } = play('wild-gen3');
    expect(steps[steps.length - 1]).toMatchObject({ kind: 'end', outcome: battle.outcome });
  });
});

describe('viewState', () => {
  test.each(PRESETS)('%s: the view matches the engine at the end', (id) => {
    const { battle, view } = play(id);
    expect(view.outcome).toBe(battle.outcome);
    const state = battle.getState();
    for (const b of activeBattlers(view)) {
      const party = state.sides[b.side].party.find(p => p.partyIndex === b.partyIndex
        && (p.owner === undefined || p.battlerIndex === b.battlerIndex));
      expect(party).toBeDefined();
      expect({ name: b.name, hp: b.hp, maxHp: b.maxHp, level: b.level, status: b.status ?? null })
        .toEqual({ name: party.name, hp: party.hp, maxHp: party.maxHp, level: party.level, status: party.status ?? null });
    }
  });

  test.each(PRESETS)('%s: the view has one battler per position, none with broken HP', (id) => {
    const { view } = play(id);
    for (const b of Object.values(view.battlers)) {
      expect(Number.isFinite(b.hp)).toBe(true);
      expect(b.hp).toBeGreaterThanOrEqual(0);
      expect(b.hp).toBeLessThanOrEqual(b.maxHp);
    }
  });

  test('battle:start sets the format and layout', () => {
    const { view } = play('double-gen3');
    expect(view.format).toBe('double');
    expect(view.layout).toEqual({ player: 2, enemy: 2 });
    expect(view.battleType).toBe('trainer');
  });

  test('a faint takes the battler off the field', () => {
    const view = createView();
    applyEvent(view, { type: 'switch:in', battlerIndex: 1, side: 1, slot: 0, partyIndex: 0, name: 'X', hp: 5, maxHp: 10 });
    applyEvent(view, { type: 'faint', battlerIndex: 1, side: 1, partyIndex: 0 });
    expect(view.battlers[1]).toMatchObject({ active: false, fainted: true, hp: 0 });
    expect(activeBattlers(view)).toEqual([]);
  });

  test('a heal on a benched party member leaves the battler on the field alone', () => {
    const view = createView();
    applyEvent(view, { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, name: 'A', hp: 5, maxHp: 10 });
    applyEvent(view, { type: 'heal', battlerIndex: 0, side: 0, partyIndex: 2, hp: 20, maxHp: 20 });
    expect(view.battlers[0].hp).toBe(5);
    applyEvent(view, { type: 'heal', battlerIndex: 0, side: 0, partyIndex: 0, hp: 9, maxHp: 10 });
    expect(view.battlers[0].hp).toBe(9);
  });

  test('switch:shift moves the battler to its new position', () => {
    const view = createView();
    applyEvent(view, { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, name: 'A', hp: 1, maxHp: 1 });
    applyEvent(view, { type: 'switch:in', battlerIndex: 2, side: 0, slot: 1, partyIndex: 1, name: 'B', hp: 1, maxHp: 1 });
    applyEvent(view, { type: 'switch:shift', battlerIndex: 2, from: 0, side: 0, slot: 1, partyIndex: 0, otherPartyIndex: 1 });
    expect(view.battlers[2]).toMatchObject({ name: 'A', slot: 1, battlerIndex: 2 });
    expect(view.battlers[0]).toMatchObject({ name: 'B', slot: 0, battlerIndex: 0 });
  });
});

// ─── Single events ──────────────────────────────────────────────────────────

/** A view with the player's A (battler 0) and a foe B (battler 1) on the field. */
function twoOnField(over = {}) {
  const view = createView();
  applyEvent(view, { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, name: 'A', level: 5, hp: 10,
    maxHp: 20, exp: 140, expLevel: 135, expNext: 179, stages: { ATK: 0 }, types: ['GRASS'], ...over });
  applyEvent(view, { type: 'switch:in', battlerIndex: 1, side: 1, slot: 0, partyIndex: 0, name: 'B', hp: 20, maxHp: 20 });
  return view;
}

describe('stepsForEvent (single events)', () => {
  test('level:up bumps the box, jumps the HP and refills EXP from the new level', () => {
    const view = twoOnField();
    const e = { type: 'level:up', battlerIndex: 0, side: 0, partyIndex: 0, level: 6, hp: 13, maxHp: 23, exp: 190,
      expLevel: 179, expNext: 236 };
    expect(stepsForEvent(e, view)).toEqual([
      { kind: 'levelUp', battlerIndex: 0, sound: 'level_up' },
      { kind: 'hp', battlerIndex: 0, from: 10, to: 13, maxHp: 23, instant: true },
      { kind: 'exp', battlerIndex: 0, from: 179, to: 190, expLevel: 179, expNext: 236 },
    ]);
    // A benched member makes the sound; both show their stats when the event has them.
    expect(stepsForEvent({ ...e, partyIndex: 3 }, view)).toEqual([{ kind: 'sound', key: 'level_up' }]);
    const stats = { oldStats: { hp: 20 }, stats: { hp: 23 } };
    const last = ev => stepsForEvent({ ...e, ...stats, ...ev }, view).at(-1);
    expect(last()).toEqual({ kind: 'levelStats', partyIndex: 0, onField: true, level: 6, ...stats });
    expect(last({ battlerIndex: -1, partyIndex: 3 })).toEqual({ kind: 'levelStats', partyIndex: 3, onField: false, level: 6, ...stats });
  });

  test('exp:gain on a benched member shows nothing; a new battler fills from its event', () => {
    const view = twoOnField({ exp: undefined });
    expect(stepsForEvent({ type: 'exp:gain', battlerIndex: 0, side: 0, partyIndex: 4, exp: 1 }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'exp:gain', battlerIndex: 0, side: 0, partyIndex: 0, exp: 150, expLevel: 135,
      expNext: 179 }, view)[0]).toMatchObject({ from: 150, to: 150 });
  });

  test('weather: set, tick and end', () => {
    const view = createView();
    expect(stepsForEvent({ type: 'weather:set', weather: 'RAIN' }, view)).toEqual([{ kind: 'weather', weather: 'RAIN' }]);
    expect(stepsForEvent({ type: 'weather:tick', weather: 'RAIN' }, view))
      .toEqual([{ kind: 'weather', weather: 'RAIN', tick: true }]);
    expect(stepsForEvent({ type: 'weather:end', weather: 'RAIN' }, view)).toEqual([{ kind: 'weather', weather: null }]);
  });

  test('switching: shift and recall', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'switch:shift', battlerIndex: 2, from: 0 }, view))
      .toEqual([{ kind: 'shift', battlerIndex: 2, from: 0 }]);
    expect(stepsForEvent({ type: 'switch:out', battlerIndex: 0, forced: 1 }, view))
      .toEqual([{ kind: 'recall', battlerIndex: 0, forced: true }]);
  });

  test('run:success: a fleeing foe runs off; the player\'s escape is a sound', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'run:success', battlerIndex: 1 }, view)).toEqual([{ kind: 'flee', battlerIndex: 1 }]);
    expect(stepsForEvent({ type: 'run:success', battlerIndex: 0 }, view))
      .toEqual([{ kind: 'sound', key: 'flee' }]);
  });

  test('a continued move (a multi-turn move\'s later turns) has no lunge', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'move:use', battlerIndex: 0, continued: true }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'move:use', battlerIndex: 0, moveType: 'FIRE' }, view))
      .toEqual([{ kind: 'moveUse', battlerIndex: 0, targets: [], moveType: 'FIRE' }]);
  });

  test('hit sounds follow effectiveness; a substitute takes the hit', () => {
    const view = twoOnField();
    const sound = eff => stepsForEvent({ type: 'move:hit', battlerIndex: 0, target: 1, effectiveness: eff }, view)[0].sound;
    expect([sound(2), sound(0.5), sound(1), sound(0)]).toEqual(['hit_strong', 'hit_weak', 'hit', 'hit']);
    expect(stepsForEvent({ type: 'substitute:damage', battlerIndex: 1 }, view))
      .toEqual([{ kind: 'hit', battlerIndex: 1, substitute: true, sound: 'hit' }]);
  });

  test('an item used makes its sound, but not one that ends the battle', () => {
    expect(stepsForEvent({ type: 'item:use', item: 'full_heal', battlerIndex: 0, side: 0, partyIndex: 0 }))
      .toEqual([{ kind: 'sound', key: 'use_item', wait: false }]);
    expect(stepsForEvent({ type: 'item:use', item: 'poke_doll', battlerIndex: 0, side: 0, partyIndex: 0, escape: true })).toEqual([]);
  });

  test('stats, types, forms and Transform', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'stat:change', battlerIndex: 1, delta: -1 }, view))
      .toEqual([{ kind: 'stat', battlerIndex: 1, up: false, sound: 'stat_down' }]);
    expect(stepsForEvent({ type: 'stat:change', battlerIndex: 1, delta: 0 }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'stat:set', battlerIndex: 1 }, view))
      .toEqual([{ kind: 'stat', battlerIndex: 1, up: true, sound: 'stat_up' }]);
    expect(stepsForEvent({ type: 'types:change', battlerIndex: 1 }, view)).toEqual([{ kind: 'refresh', battlerIndex: 1 }]);
    expect(stepsForEvent({ type: 'tera:activate', battlerIndex: 1, teraType: 'FIRE', types: ['FIRE'] }, view))
      .toEqual([{ kind: 'tera', battlerIndex: 1, teraType: 'FIRE' }]);
    expect(stepsForEvent({ type: 'form:change', battlerIndex: 1 }, view))
      .toEqual([{ kind: 'sprite', battlerIndex: 1, sound: 'form_change' }]);
    expect(stepsForEvent({ type: 'transform', battlerIndex: 1 }, view)).toEqual([{ kind: 'sprite', battlerIndex: 1 }]);
  });

  test('status and Substitute', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'status:cure', battlerIndex: 0 }, view))
      .toEqual([{ kind: 'status', battlerIndex: 0, status: null }]);
    expect(stepsForEvent({ type: 'status:cure', battlerIndex: 0, partyIndex: 5 }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'volatile:add', battlerIndex: 0, tag: 'SUBSTITUTE' }, view))
      .toEqual([{ kind: 'substitute', battlerIndex: 0, on: true }]);
    expect(stepsForEvent({ type: 'volatile:add', battlerIndex: 0, tag: 'CONFUSED' }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'volatile:remove', battlerIndex: 0, tag: 'SUBSTITUTE' }, view))
      .toEqual([{ kind: 'substitute', battlerIndex: 0, on: false }]);
    expect(stepsForEvent({ type: 'volatile:remove', battlerIndex: 0, tag: 'CONFUSED' }, view)).toEqual([]);
  });

  test('a blocked throw bounces off its target (the Pokémon stays); catch:blocked adds nothing; ability:show for a battler that left', () => {
    const view = twoOnField();
    expect(stepsForEvent({ type: 'catch:throw', ball: 'poke_ball', target: 1, critical: false, blocked: 'trainer' }, view))
      .toEqual([{ kind: 'blocked', ball: 'poke_ball', target: 1, blocked: 'trainer' }]);
    expect(stepsForEvent({ type: 'catch:throw', ball: 'poke_ball', target: 1, critical: false }, view))
      .toEqual([{ kind: 'throw', ball: 'poke_ball', target: 1, critical: false }]);
    expect(stepsForEvent({ type: 'catch:blocked', ball: 'poke_ball', reason: 'trainer' }, view)).toEqual([]);
    expect(stepsForEvent({ type: 'ability:show', battlerIndex: 5, ability: 'STATIC' }, view)[0])
      .toMatchObject({ side: 0, name: '' });
  });
});

describe('applyEvent (single events)', () => {
  test('a recall leaves the field; a level-up updates level, HP and EXP on the field only', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'level:up', battlerIndex: 0, partyIndex: 3, level: 9 });
    expect(view.battlers[0].level).toBe(5);
    applyEvent(view, { type: 'level:up', battlerIndex: 0, partyIndex: 0, level: 6, hp: 13, maxHp: 23, exp: 190,
      expLevel: 179, expNext: 236 });
    expect(view.battlers[0]).toMatchObject({ level: 6, hp: 13, maxHp: 23, exp: 190, expLevel: 179, expNext: 236 });
    applyEvent(view, { type: 'switch:out', battlerIndex: 0 });
    expect(view.battlers[0].active).toBe(false);
  });

  test('stat stages: change, set and reset', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'stat:change', battlerIndex: 0, stat: 'ATK', stage: 2 });
    expect(view.battlers[0].stages.ATK).toBe(2);
    applyEvent(view, { type: 'stat:set', battlerIndex: 0, stages: { ATK: 6, DEF: 1 } });
    expect(view.battlers[0].stages).toEqual({ ATK: 6, DEF: 1 });
    applyEvent(view, { type: 'stat:reset', battlerIndex: 0 });
    expect(view.battlers[0].stages).toEqual({ ATK: 0, DEF: 0 });
    applyEvent(view, { type: 'stat:reset', battlerIndex: 1 }); // no stages yet
    applyEvent(view, { type: 'stat:change', battlerIndex: 4, stat: 'ATK', stage: 1 }); // nobody there
    applyEvent(view, { type: 'stat:set', battlerIndex: 1 });
    expect(view.battlers[1].stages).toEqual({});
  });

  test('types, forms, Transform and Substitute', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'types:change', battlerIndex: 0, types: ['WATER'] });
    expect(view.battlers[0].types).toEqual(['WATER']);
    applyEvent(view, { type: 'types:change', battlerIndex: 0 });
    expect(view.battlers[0].types).toEqual([]);
    applyEvent(view, { type: 'tera:activate', battlerIndex: 0, teraType: 'FIRE', types: ['FIRE'] });
    expect(view.battlers[0]).toMatchObject({ teraType: 'FIRE', types: ['FIRE'] });
    applyEvent(view, { type: 'form:change', battlerIndex: 1, form: 'SUNNY' });
    expect(view.battlers[1].form).toBe('SUNNY');
    applyEvent(view, { type: 'transform', battlerIndex: 1, species: 132, types: ['NORMAL'], stages: { ATK: 1 } });
    expect(view.battlers[1]).toMatchObject({ species: 132, types: ['NORMAL'], stages: { ATK: 1 }, transformed: true });
    applyEvent(view, { type: 'transform', battlerIndex: 1, species: 1 });
    expect(view.battlers[1]).toMatchObject({ types: [], stages: {} });
    applyEvent(view, { type: 'volatile:add', battlerIndex: 1, tag: 'SUBSTITUTE' });
    expect(view.battlers[1].substitute).toBe(true);
    applyEvent(view, { type: 'volatile:add', battlerIndex: 1, tag: 'CONFUSED' });
    applyEvent(view, { type: 'volatile:remove', battlerIndex: 1, tag: 'CONFUSED' });
    expect(view.battlers[1].substitute).toBe(true);
    applyEvent(view, { type: 'volatile:remove', battlerIndex: 1, tag: 'SUBSTITUTE' });
    expect(view.battlers[1].substitute).toBe(false);
  });

  test('status: set, and a cure only on the field', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'status:set', battlerIndex: 1, status: 'BURN' });
    applyEvent(view, { type: 'status:cure', battlerIndex: 1, side: 0 }); // the other side's party
    expect(view.battlers[1].status).toBe('BURN');
    applyEvent(view, { type: 'status:cure', battlerIndex: 1 });
    expect(view.battlers[1].status).toBeNull();
  });

  test('boss bars, catches, flights and weather', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'boss:segment-break', battlerIndex: 1, segments: 3, shieldsLeft: 1 });
    expect(view.battlers[1].boss).toEqual({ segments: 3, shieldsLeft: 1 });
    applyEvent(view, { type: 'boss:segment-break', battlerIndex: 7, segments: 3, shieldsLeft: 0 });
    applyEvent(view, { type: 'catch:success', target: -1 });
    expect(view.battlers[1].active).toBe(true);
    applyEvent(view, { type: 'run:success', battlerIndex: 0 });
    expect(view.battlers[0].active).toBe(true); // the player ran: the battle ends, nothing leaves
    applyEvent(view, { type: 'run:success', battlerIndex: 1 });
    expect(view.battlers[1].active).toBe(false);
    applyEvent(view, { type: 'weather:set', weather: 'HAIL' });
    expect(view.weather).toBe('HAIL');
    applyEvent(view, { type: 'weather:end' });
    expect(view.weather).toBeNull();
    applyEvent(view, { type: 'turn:start', turn: 4 });
    expect(view.turn).toBe(4);
  });

  test('switch:shift into an empty spot, or from nobody', () => {
    const view = twoOnField();
    applyEvent(view, { type: 'switch:shift', battlerIndex: 2, from: 0, slot: 1 });
    expect(view.battlers[2]).toMatchObject({ name: 'A', slot: 1 });
    expect(view.battlers[0]).toBeUndefined();
    applyEvent(view, { type: 'switch:shift', battlerIndex: 0, from: 4, slot: 0 });
    expect(view.battlers[0]).toBeUndefined();
  });
});

describe('damage numbers', () => {
  const view = () => {
    const v = createView();
    applyEvent(v, { type: 'switch:in', battlerIndex: 1, side: 1, slot: 0, partyIndex: 0, name: 'POOCHYENA', species: 261,
      level: 3, hp: 12, maxHp: 12 });
    return v;
  };
  const kinds = steps => steps.map(s => s.kind);

  test('an attack\'s damage splashes its number, then drains the HP bar', () => {
    const steps = stepsForEvent({ type: 'damage', battlerIndex: 1, amount: 5, hp: 7, maxHp: 12, cause: 'move' }, view());
    expect(kinds(steps)).toEqual(['damageNumber', 'hp']);
    expect(steps[0]).toMatchObject({ battlerIndex: 1, amount: 5, style: 'attack' });
  });

  test('Future Sight landing counts as an attack', () => {
    expect(ATTACK_DAMAGE_CAUSES.has('futureSight')).toBe(true);
    const steps = stepsForEvent({ type: 'damage', battlerIndex: 1, amount: 9, hp: 3, maxHp: 12, cause: 'futureSight' },
      view());
    expect(kinds(steps)).toEqual(['damageNumber', 'hp']);
    expect(steps[0].style).toBe('attack');
  });

  test.each(['poison', 'burn', 'recoil', 'weather', 'confusion', 'leechSeed'])('a plain number for %s damage', (cause) => {
    const steps = stepsForEvent({ type: 'damage', battlerIndex: 1, amount: 1, hp: 11, maxHp: 12, cause }, view());
    expect(kinds(steps)).toEqual(['damageNumber', 'hp']);
    expect(steps[0]).toMatchObject({ battlerIndex: 1, amount: 1, style: 'plain' });
  });

  test.each(['move', 'drain', 'item', 'ability'])('a heal number for a %s heal, then the HP bar fills', (cause) => {
    const v = view();
    v.battlers[1].hp = 4;
    const steps = stepsForEvent({ type: 'heal', battlerIndex: 1, amount: 6, hp: 10, maxHp: 12, cause }, v);
    expect(kinds(steps)).toEqual(['damageNumber', 'hp']);
    expect(steps[0]).toMatchObject({ battlerIndex: 1, amount: 6, style: 'heal' });
  });

  test('no number for a heal that gained nothing, or one on a Pokémon in the party', () => {
    expect(kinds(stepsForEvent({ type: 'heal', battlerIndex: 1, amount: 0, hp: 12, maxHp: 12 }, view()))).toEqual(['hp']);
    expect(stepsForEvent({ type: 'heal', battlerIndex: 3, amount: 5, hp: 9, maxHp: 12, cause: 'item', side: 1,
      partyIndex: 2 }, view())).toEqual([]);
  });

  test('no number when the attack took no HP', () => {
    const steps = stepsForEvent({ type: 'damage', battlerIndex: 1, amount: 0, hp: 12, maxHp: 12, cause: 'move' }, view());
    expect(kinds(steps)).toEqual(['hp']);
  });

  test('a hit on a Substitute shows the damage the doll took', () => {
    const steps = stepsForEvent({ type: 'substitute:damage', battlerIndex: 1, amount: 4, hp: 2 }, view());
    expect(kinds(steps)).toEqual(['hit', 'damageNumber']);
    expect(steps[1]).toMatchObject({ amount: 4, style: 'attack' });
  });

  test('a played battle: one number per attack that took HP, each after the hit it belongs to', () => {
    const { events, steps } = play('wild-gen3');
    const attacks = events.filter(e => e.type === 'damage' && ATTACK_DAMAGE_CAUSES.has(e.cause) && e.amount > 0);
    const numbers = steps.filter(s => s.kind === 'damageNumber' && s.style === 'attack');
    expect(attacks.length).toBeGreaterThan(0);
    expect(numbers.map(s => s.amount)).toEqual(attacks.map(e => e.amount));
    for (const n of numbers) {
      const before = steps.slice(0, steps.indexOf(n)).reverse().find(s => s.kind === 'hit');
      expect(before.battlerIndex).toBe(n.battlerIndex);
    }
  });
});
