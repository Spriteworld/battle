/**
 * Engine event → presentation steps. Each engine event becomes zero or more steps the scene's StepRunner
 * plays in order (show text, tween an HP bar, play the faint drop …). Text only ever comes from `message`
 * events, which the engine already orders the way the games print them. Every event type in docs/Events.md
 * has an entry here, even if it shows nothing (`NO_STEPS`); a test enforces that.
 *
 * Steps are plain objects `{ kind, ... }`, built from the event and the view *before* the event is applied
 * (so a step can tween from the old HP to the new). No Phaser here.
 */

/**
 * @typedef {object} Step
 * @property {string} kind `intro`, `text`, `sendOut`, `shift`, `recall`, `faint`, `flee`, `trainerIn`, `trainerOut`,
 *   `moveUse`, `hit`, `damageNumber`, `hp`, `status`, `stat`, `substitute`, `sprite`, `tera`, `ability`, `refresh`,
 *   `boss`, `exp`, `levelUp`, `levelStats`, `throw`, `blocked`, `shake`, `breakFree`, `caught`, `safariThrow`,
 *   `safariReaction`, `unveil`, `weather`, `sound`, `end`
 */

const NO_STEPS = () => [];

/** Sound effect keys the steps use (files in `se/`). */
export const SOUNDS = {
  hit: 'hit', hitStrong: 'hit_strong', hitWeak: 'hit_weak', faint: 'faint', levelUp: 'level_up',
  statUp: 'stat_up', statDown: 'stat_down', select: 'menu_open', danger: 'danger', useItem: 'use_item', flee: 'flee',
};

/** @type {Record<string, (event: object, view: import('./viewState.js').BattleView) => Step[]>} */
export const EVENT_STEPS = {
  // ── Flow ──
  'battle:start': e => [{ kind: 'intro', battleType: e.battleType, sides: e.sides }],
  'turn:start': NO_STEPS,
  'turn:end': NO_STEPS,
  request: NO_STEPS,
  message: e => [{ kind: 'text', key: e.key, text: e.text }],
  'trainer:controller': NO_STEPS,
  'trainer:return': e => [{ kind: 'trainerIn', mid: !!e.mid }],
  'trainer:leave': () => [{ kind: 'trainerOut' }],
  'pokemon:pokerus': NO_STEPS,
  'battle:end': e => [{ kind: 'end', outcome: e.outcome }],

  // ── Switching ──
  'switch:in': (e, view) => [{
    kind: 'sendOut',
    battlerIndex: e.battlerIndex,
    side: e.side,
    // Wild Pokémon appear without a ball; trainers' (and the player's) come out of one.
    ball: !(e.side === 1 && (e.wild || view.battleType === 'wild')),
  }],
  'switch:shift': e => [{ kind: 'shift', battlerIndex: e.battlerIndex, from: e.from }],
  'switch:out': e => [{ kind: 'recall', battlerIndex: e.battlerIndex, forced: !!e.forced }],
  faint: e => [{ kind: 'faint', battlerIndex: e.battlerIndex }, { kind: 'sound', key: SOUNDS.faint, wait: false }],
  'run:success': (e, view) => (view.battlers[e.battlerIndex]?.side === 1
    ? [{ kind: 'flee', battlerIndex: e.battlerIndex }]
    : [{ kind: 'sound', key: SOUNDS.flee }]),
  'run:fail': NO_STEPS,

  // ── Moves ──
  'move:use': e => (e.continued ? [] : [{ kind: 'moveUse', battlerIndex: e.battlerIndex, targets: e.targets || [],
    moveType: e.moveType }]),
  'move:pp-change': NO_STEPS,
  'move:hit': e => [{
    kind: 'hit', battlerIndex: e.target, source: e.battlerIndex, crit: !!e.crit, effectiveness: e.effectiveness ?? 1,
    sound: e.effectiveness > 1 ? SOUNDS.hitStrong : e.effectiveness < 1 && e.effectiveness > 0 ? SOUNDS.hitWeak : SOUNDS.hit,
  }],
  'move:miss': NO_STEPS,
  'move:no-effect': NO_STEPS,
  'move:fail': NO_STEPS,
  'move:protected': NO_STEPS,
  'move:call': NO_STEPS,
  'move:bounce': NO_STEPS,
  'move:snatch': NO_STEPS,
  'move:slot': NO_STEPS,

  // ── HP ──
  // The HP lost or gained splashes its number on the Pokémon (or on its Substitute) as the HP bar moves.
  damage: (e, view) => [...damageNumber(e), hpStep(e, view)],
  heal: (e, view) => (onFieldBattler(e, view) ? [...damageNumber(e, 'heal'), hpStep(e, view)] : []),
  'substitute:damage': e => [
    { kind: 'hit', battlerIndex: e.battlerIndex, substitute: true, sound: SOUNDS.hit },
    ...damageNumber({ ...e, cause: 'move' }).map(st => ({ ...st, substitute: true })),
  ],
  'boss:segment-break': e => [{ kind: 'boss', battlerIndex: e.battlerIndex, segments: e.segments,
    shieldsLeft: e.shieldsLeft }],
  'raid:turn-limit': NO_STEPS,
  'raid:faint-limit': NO_STEPS,
  'raid:revive': NO_STEPS,

  // ── Status and stats ──
  'status:set': e => [{ kind: 'status', battlerIndex: e.battlerIndex, status: e.status }],
  'status:cure': (e, view) => (onFieldBattler(e, view) ? [{ kind: 'status', battlerIndex: e.battlerIndex, status: null }] : []),
  'volatile:add': e => (e.tag === 'SUBSTITUTE' ? [{ kind: 'substitute', battlerIndex: e.battlerIndex, on: true }] : []),
  'volatile:remove': e => (e.tag === 'SUBSTITUTE' ? [{ kind: 'substitute', battlerIndex: e.battlerIndex, on: false }] : []),
  'stat:change': e => (e.delta ? [{ kind: 'stat', battlerIndex: e.battlerIndex, up: e.delta > 0,
    sound: e.delta > 0 ? SOUNDS.statUp : SOUNDS.statDown }] : []),
  'stat:set': e => [{ kind: 'stat', battlerIndex: e.battlerIndex, up: true, sound: SOUNDS.statUp }],
  'stat:reset': NO_STEPS,
  'stats:set': NO_STEPS,
  'types:change': e => [{ kind: 'refresh', battlerIndex: e.battlerIndex }],
  'tera:activate': e => [{ kind: 'tera', battlerIndex: e.battlerIndex, teraType: e.teraType }],
  'form:change': e => [{ kind: 'sprite', battlerIndex: e.battlerIndex, sound: 'form_change' }],
  // The move's own animation has made its sound.
  transform: e => [{ kind: 'sprite', battlerIndex: e.battlerIndex }],
  'ability:change': NO_STEPS,
  'ability:show': (e, view) => [{ kind: 'ability', battlerIndex: e.battlerIndex, side: e.side ?? view.battlers[e.battlerIndex]?.side ?? 0,
    name: view.battlers[e.battlerIndex]?.name ?? '', ability: e.ability, passive: !!e.passive }],

  // ── Items and money ──
  // pokefirered's SE_USE_ITEM, for the player's items and a trainer's. One that ends the battle (a Poké Doll) has none.
  'item:use': e => (e.escape ? [] : [{ kind: 'sound', key: SOUNDS.useItem, wait: false }]),
  'item:change': NO_STEPS,
  'item:consume': NO_STEPS,
  'item:double-prize': NO_STEPS,
  coins: NO_STEPS,
  'money:gain': NO_STEPS,
  'item:pickup': NO_STEPS,

  // ── Catching ──
  // A blocked throw (`blocked` set: a trainer's Pokémon, or one that dodges) is one ball that bounces off, with the
  // Pokémon left where it is; the `catch:blocked` after it only brings the text.
  'catch:throw': e => (e.blocked
    ? [{ kind: 'blocked', ball: e.ball, target: e.target, blocked: e.blocked }]
    : [{ kind: 'throw', ball: e.ball, target: e.target, critical: !!e.critical }]),
  'catch:blocked': () => [],
  'catch:shake': e => [{ kind: 'shake', target: e.target, shake: e.shake }],
  'catch:fail': e => [{ kind: 'breakFree', target: e.target }],
  'catch:success': e => [{ kind: 'caught', target: e.target, ...(e.remaining ? { remaining: e.remaining } : {}) }],

  // ── Safari Zone ──
  'safari:balls': NO_STEPS, // the box follows the view
  'safari:throw': e => [{ kind: 'safariThrow', thrown: e.thrown, target: e.target }],
  'safari:reaction': e => [{ kind: 'safariReaction', battlerIndex: e.battlerIndex, reaction: e.reaction }],

  // ── Pokémon Tower ──
  'ghost:unveil': e => [{ kind: 'unveil', battlerIndex: e.battlerIndex }],

  // ── EXP ──
  'exp:gain': (e, view) => (onFieldBattler(e, view) ? [{
    kind: 'exp', battlerIndex: e.battlerIndex, from: view.battlers[e.battlerIndex].exp ?? e.exp, to: e.exp,
    expLevel: e.expLevel, expNext: e.expNext,
  }] : []),
  'level:up': (e, view) => [...(onFieldBattler(e, view) ? [
    { kind: 'levelUp', battlerIndex: e.battlerIndex, sound: SOUNDS.levelUp },
    { kind: 'hp', battlerIndex: e.battlerIndex, from: view.battlers[e.battlerIndex].hp, to: e.hp, maxHp: e.maxHp,
      instant: true },
    { kind: 'exp', battlerIndex: e.battlerIndex, from: e.expLevel, to: e.exp, expLevel: e.expLevel,
      expNext: e.expNext },
  ] : [{ kind: 'sound', key: SOUNDS.levelUp }]),
  // The stats go up for every party member, with a banner naming one that isn't on the field.
  ...(e.stats && e.oldStats ? [{ kind: 'levelStats', partyIndex: e.partyIndex, onField: onFieldBattler(e, view),
    level: e.level, oldStats: e.oldStats, stats: e.stats }] : [])],
  'move:learned': NO_STEPS,
  'move:not-learned': NO_STEPS,
  'evolution:pending': NO_STEPS,

  // ── Field ──
  'weather:set': e => [{ kind: 'weather', weather: e.weather }],
  'weather:tick': e => [{ kind: 'weather', weather: e.weather, tick: true }],
  'weather:end': () => [{ kind: 'weather', weather: null }],
  'side:add': NO_STEPS,
  'side:end': NO_STEPS,
  'field:add': NO_STEPS,
  'field:end': NO_STEPS,
  'slot:add': NO_STEPS,
  'slot:remove': NO_STEPS,
};

/**
 * The steps for one event. Unknown types (a newer engine) show nothing.
 *
 * @param {object} event
 * @param {import('./viewState.js').BattleView} view the view before the event is applied
 * @returns {Step[]}
 */
export function stepsForEvent(event, view) {
  const fn = EVENT_STEPS[event.type];
  return fn ? fn(event, view).map(step => ({ ...step, seq: event.seq })) : [];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** `damage` causes that are an attack landing on its target (docs/Events.md); recoil, poison and the like aren't. */
export const ATTACK_DAMAGE_CAUSES = new Set(['move', 'futureSight']);

/**
 * The number for HP lost or gained, or nothing when none was. Its style: 'heal', 'attack' for an attack's damage
 * (the scene takes its crit and effectiveness from the `move:hit`) or 'plain' for any other damage.
 */
function damageNumber(e, style = ATTACK_DAMAGE_CAUSES.has(e.cause ?? 'move') ? 'attack' : 'plain') {
  if (!(e.amount > 0)) return [];
  return [{ kind: 'damageNumber', battlerIndex: e.battlerIndex, amount: e.amount, style }];
}

function hpStep(e, view) {
  const before = view.battlers[e.battlerIndex];
  return { kind: 'hp', battlerIndex: e.battlerIndex, from: before?.hp ?? e.hp, to: e.hp, maxHp: e.maxHp };
}

/** Whether a party-member event is about the battler now at its battlerIndex. */
function onFieldBattler(e, view) {
  const b = view.battlers[e.battlerIndex];
  if (!b || !b.active) return false;
  if (e.partyIndex != null && b.partyIndex !== e.partyIndex) return false;
  if (e.side != null && b.side !== e.side) return false;
  return true;
}
