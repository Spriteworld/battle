/**
 * Which move animations a batch of engine events plays, and where: PokeRogue's rules read from the event log. Pure.
 *
 * - A move that worked on someone plays as it is used, on every Pokémon it worked on; one that failed, missed or did
 *   nothing to all of them doesn't (Explosion and Self-Destruct always do: the user goes up either way).
 * - A multi-hit move plays again for each further hit.
 * - The charging turn of a two-turn move, and Future Sight as it is foreseen, play the move's `-charging` animation.
 * - Future Sight landing plays the move's own.
 * - A binding move going on (Gen 1's Wrap) doesn't play again.
 * - A bounced move plays from the Pokémon that sends it back.
 */

/** Always played: the user blows up whether or not anyone is hit. */
const ALWAYS = new Set([120, 153, 802]); // Self-Destruct, Explosion, Misty Explosion

/** What ends a move's own run of events. */
const ENDS = new Set(['move:use', 'move:call', 'move:bounce', 'move:snatch', 'slot:remove', 'turn:end', 'battle:end']);
/** The move did nothing to `target` (or, without one, to anybody). */
const FAILED = new Set(['move:fail', 'move:miss', 'move:no-effect', 'move:protected']);

/**
 * @typedef {object} MoveAnimCue
 * @property {number} moveId
 * @property {boolean} charging play the `-charging` animation
 * @property {number} user battlerIndex
 * @property {number[]} targets battler indices: the user, for a move with no target; empty for a charging turn, which
 *   doesn't say whom it is aimed at
 * @property {number[]} gone Pokémon that stay out of sight after it: targets sent away (Roar), a user off to Fly or Dig
 */

/**
 * @param {object[]} events one driver batch
 * @returns {Map<number, MoveAnimCue>} the animation to play before the event at that index
 */
export function planMoveAnims(events = []) {
  const cues = new Map();
  /** The move going on: its id and how often it has hit each target. */
  let open = null;
  events.forEach((e, i) => {
    if (e.type === 'move:use' || e.type === 'move:bounce') {
      const bounce = e.type === 'move:bounce';
      const use = usedMove(events, i, bounce ? [e.target] : e.targets ?? []);
      open = { moveId: e.moveId, hits: {} };
      const targets = use.targets ?? [e.battlerIndex];
      if (targets.length && !e.continued) {
        cues.set(i, { moveId: e.moveId, charging: use.foreseen, user: e.battlerIndex, targets, gone: use.gone });
      }
    } else if (e.type === 'move:hit') {
      const landing = open?.moveId !== e.moveId;
      if (landing) open = { moveId: e.moveId, hits: {} };
      open.hits[e.target] = (open.hits[e.target] ?? 0) + 1;
      if (landing || open.hits[e.target] > 1) {
        cues.set(i, { moveId: e.moveId, charging: false, user: e.battlerIndex ?? e.target, targets: [e.target], gone: [] });
      }
    } else if (e.type === 'volatile:add' && e.tag === 'CHARGING' && e.moveId != null) {
      // Fly, Dig…: the tag that takes it out of sight comes right after.
      const up = events.slice(i + 1, i + 4).some(n => n.type === 'volatile:add' && n.tag === 'SEMI_INVULNERABLE'
        && n.battlerIndex === e.battlerIndex);
      cues.set(i, { moveId: e.moveId, charging: true, user: e.battlerIndex, targets: [], gone: up ? [e.battlerIndex] : [] });
    } else if (ENDS.has(e.type)) {
      open = null;
    }
  });
  return cues;
}

/**
 * What came of the move used at `start`: the targets it worked on (`null` for a move with none, `[]` when it did
 * nothing), the ones it sent away, and whether it was foreseen (Future Sight) rather than carried out.
 */
function usedMove(events, start, aimed) {
  const { moveId, battlerIndex: user } = events[start];
  const failed = new Set();
  const hit = new Set();
  const gone = [];
  let whole = false;
  let foreseen = false;
  for (let i = start + 1; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'move:bounce' && e.moveId === moveId) failed.add(e.battlerIndex);
    if (ENDS.has(e.type)) break;
    if (e.type === 'move:hit') hit.add(e.target);
    else if (e.type === 'slot:add' && e.effect === 'FUTURE_SIGHT') foreseen = true;
    else if (e.type === 'switch:out' && e.forced && e.battlerIndex !== user) gone.push(e.battlerIndex);
    else if (FAILED.has(e.type)) {
      if (e.target == null) whole ||= !hit.size;
      else if (!hit.has(e.target)) failed.add(e.target);
    }
  }
  if (ALWAYS.has(moveId)) return { targets: aimed.length ? aimed : null, gone, foreseen };
  if (whole) return { targets: [], gone, foreseen };
  return { targets: aimed.length ? aimed.filter(t => !failed.has(t)) : null, gone, foreseen };
}
