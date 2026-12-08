import { RNG, getAllMoveDefs, getBattleItemEffect, formatLayout, Abilities } from '@spriteworld/pokemon-data';
import { TEST_RULESET } from './testRuleset.js';
import { aiItemType, MAX_TRAINER_ITEMS } from '../ai/trainerItems.js';

/** Gen 1-valid species (also valid in Gens 2–3). */
export const SPECIES = ['bulbasaur', 'charmander', 'squirtle', 'pikachu', 'pidgey', 'rattata', 'geodude', 'gastly', 'abra', 'machop', 'onix', 'eevee', 'snorlax', 'magikarp'];

const STRUGGLE = 165;
const pools = new Map();

/**
 * Every move of a generation except Struggle (the fuzz draws movesets from all of them).
 * @param {number} generation
 * @returns {string[]}
 */
export function movePool(generation) {
  if (!pools.has(generation)) {
    pools.set(generation, getAllMoveDefs(generation).filter(d => d.id !== STRUGGLE).map(d => d.name));
  }
  return pools.get(generation);
}

/**
 * Random party for fuzzing, drawn from a seeded RNG.
 * @param {RNG} r
 * @param {number} size
 * @param {number} generation
 * @param {string[]} [abilities] - When given, half the party gets one of these instead of its own
 *   (draws from `r` only then, so parties without it stay the same per seed)
 */
export function randomParty(r, size, generation, abilities) {
  const moves = movePool(generation);
  return Array.from({ length: size }, () => {
    const spec = {
      species: SPECIES[r.int(SPECIES.length)],
      level: 5 + r.int(50),
      moves: Array.from({ length: 1 + r.int(4) }, () => moves[r.int(moves.length)]),
    };
    if (abilities?.length && r.int(2) === 0) spec.ability = abilities[r.int(abilities.length)];
    return spec;
  });
}

/** A random legal response to a request. */
export function randomResponse(r, request) {
  if (request.kind === 'learnMove') {
    const opts = [null, ...request.moves.filter(m => m.forgettable).map(m => m.index)];
    return { forget: opts[r.int(opts.length)] };
  }
  if (request.kind === 'switch') {
    // Each slot's own options (several trainers: its trainer's bench), none picked twice.
    const used = new Set();
    return {
      switches: request.slots.map(s => {
        const opts = s.options.filter(p => !used.has(p));
        const partyIndex = opts[r.int(opts.length)];
        used.add(partyIndex);
        return { slot: s.slot, partyIndex };
      }),
    };
  }
  if (request.kind === 'catch') {
    return { catches: request.trainers.map(t => ({ owner: t.owner, item: r.int(3) ? t.balls[r.int(t.balls.length)].item : null })) };
  }
  const usedSwitch = new Set();
  const commands = request.slots.map(s => {
    const free = s.switchOptions.filter(p => !usedSwitch.has(p));
    if (free.length && r.int(8) === 0) {
      const partyIndex = free[r.int(free.length)];
      usedSwitch.add(partyIndex);
      return { type: 'switch', slot: s.slot, partyIndex };
    }
    // Triples: now and then an edge Pokémon shifts to the centre (no draw elsewhere, so other formats' streams are unchanged).
    if (s.canShift && r.int(10) === 0) return { type: 'shift', slot: s.slot };
    const usable = s.moves.filter(m => !m.disabled);
    if (!usable.length) return { type: 'fight', slot: s.slot, moveIndex: -1 };
    const m = usable[r.int(usable.length)];
    const c = { type: 'fight', slot: s.slot, moveIndex: m.moveIndex };
    if (m.targets.length) c.target = m.targets[r.int(m.targets.length)];
    return c;
  });
  return { commands };
}

/**
 * One trainer per player slot (`trainers` fuzz): 1–2 Pokémon and 0–2 Poké Balls each; the first is human,
 * the others human or AI at random.
 */
function randomTrainers(r, slots, generation, abilities) {
  return Array.from({ length: slots }, (_, i) => ({
    id: `p${i + 1}`,
    party: randomParty(r, 1 + r.int(2), generation, abilities),
    bag: { poke_ball: r.int(3) },
    controller: i === 0 || r.int(2) ? 'human' : 'ai',
  }));
}

/** Items the `ai` fuzz hands enemy trainers (those a trainer can use in the generation are kept). */
const TRAINER_ITEM_POOL = ['potion', 'super_potion', 'hyper_potion', 'max_potion', 'full_restore', 'full_heal', 'antidote',
  'parlyz_heal', 'awakening', 'burn_heal', 'ice_heal', 'x_attack', 'x_defend', 'x_speed', 'x_special', 'x_accuracy',
  'dire_hit', 'guard_spec'];

/** 0–4 trainer items for the `ai` fuzz. */
function randomTrainerItems(r, generation) {
  const pool = TRAINER_ITEM_POOL.filter(id => aiItemType(getBattleItemEffect(id, generation)));
  return Array.from({ length: r.int(MAX_TRAINER_ITEMS + 1) }, () => pool[r.int(pool.length)]);
}

/**
 * Play a whole battle with random player responses.
 * `abilities`: an ability pool handed to randomParty (the doubles fuzz uses the targeting abilities).
 * `trainers`: one trainer per player slot (randomTrainers), with now and then one dropping out or joining back
 * (`setController`, logged in `responses` as `{ setController }`); `ruleset` replaces the test ruleset.
 * `ai`: smart vs smart. Every player slot is an AI trainer (`smart`, which switches), the enemy plays `smart` and,
 * in a trainer battle, carries 0–4 random items. Requests left over (switches, catches, moves to learn) get
 * random answers.
 * @returns {{battle: import('../Battle.js').default, responses: object[]}}
 */
export function playRandom(Battle, {
  seed, generation = 3, format = 'single', type = 'trainer', maxSteps = 600, abilities, trainers = false, ruleset = TEST_RULESET,
  ai = false, passives = false,
}) {
  const r = new RNG(seed ^ 0x5eed);
  const layout = formatLayout(format);
  // At least one Pokémon per player slot; a wild side is exactly its slots.
  const size = Math.min(6, layout.player + r.int(3)); // a party holds six at most
  const config = {
    seed, generation, format, type, ruleset,
    player: trainers ? { trainers: randomTrainers(r, layout.player, generation, abilities) } : { party: randomParty(r, size, generation, abilities) },
    enemy: { party: randomParty(r, type === 'wild' ? layout.enemy : Math.max(size, layout.enemy), generation, abilities), name: 'RIVAL' },
  };
  if (ai) {
    config.player = {
      trainers: randomTrainers(r, layout.player, generation, abilities)
        .map(t => ({ ...t, controller: 'ai', ai: 'smart', aiFlags: [] })),
    };
    config.enemy.ai = 'smart';
    if (type === 'trainer') config.enemy.items = randomTrainerItems(r, generation);
  }
  if (passives) {
    // PokeRogue passives on, each Pokémon with a random Gen 3 ability as its passive. A separate RNG, so the
    // battle's parties and responses stay those of the same seed without passives.
    const pr = new RNG(seed ^ 0xa55);
    const keys = Abilities.GEN3_ABILITY_KEYS;
    const specs = [...(config.player.party ?? config.player.trainers.flatMap(t => t.party)), ...config.enemy.party];
    for (const spec of specs) spec.passive = keys[pr.int(keys.length)];
    config.options = { extras: { passives: true } };
  }
  const battle = new Battle(config);
  let { request } = battle.start();
  const responses = [];
  for (let i = 0; i < maxSteps && request.kind !== 'end'; i++) {
    if (trainers && r.int(12) === 0) {
      // Flip one trainer: a human drops out (the AI takes over) or an AI-played trainer is taken back.
      const t = battle.field.player.trainers[r.int(layout.player)];
      const setController = { trainer: t.id, controller: t.controller === 'ai' ? 'human' : 'ai' };
      responses.push({ setController });
      ({ request } = battle.setController(setController.trainer, setController.controller));
      continue;
    }
    const response = randomResponse(r, request);
    responses.push(response);
    ({ request } = battle.submit(response));
  }
  return { battle, config, responses, request };
}
