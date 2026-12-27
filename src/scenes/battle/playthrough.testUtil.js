/**
 * Test helper: play a harness preset to the end through CommandFlow, as a player picking menu options would.
 * Not a test file (Jest only runs `*.test.js`).
 */
import Battle from '../../engine/Battle.js';
import { configFromSetup } from '../../dev/harness/HarnessApp.js';
import { presetById } from '../../dev/harness/presets.js';
import CommandFlow from './commandFlow.js';

/**
 * Answer every screen of a flow with a simple policy.
 *
 * @param {CommandFlow} flow
 * @param {object} [policy]
 * @param {(screen: object) => string} [policy.command] the command to pick (default `fight`)
 * @param {(screen: object) => *} [policy.bag] the bag item to pick
 * @param {(screen: object) => string} [policy.safari] the Safari command to pick (default `ball`)
 * @param {(screen: object) => number|undefined} [policy.move] the moveIndex to pick (default the first usable)
 */
export function autoAnswer(flow, policy = {}) {
  for (let guard = 0; !flow.done; guard++) {
    if (guard > 50) throw new Error(`flow stuck on ${flow.screen?.kind}`);
    const s = flow.screen;
    let out;
    switch (s.kind) {
      case 'command': out = flow.choose(policy.command?.(s) ?? 'fight'); break;
      case 'fight': out = flow.choose(policy.move?.(s) ?? s.moves.find(m => !m.disabled).moveIndex); break;
      case 'target': out = flow.choose((s.targets.find(t => t.side === 1) ?? s.targets[0]).battlerIndex); break;
      case 'party': out = flow.choose((s.party.find(p => p.selectable) ?? s.party[0]).partyIndex); break;
      case 'bag': out = flow.choose(policy.bag?.(s) ?? s.items[0].item); break;
      case 'ballTarget': out = flow.choose(s.targets[0]); break;
      case 'ppMove': out = flow.choose(0); break;
      case 'learnMove': out = flow.choose(s.moves.find(m => m.forgettable !== false).index); break;
      case 'confirm': out = flow.choose(true); break;
      case 'safari': out = flow.choose(policy.safari?.(s) ?? 'ball'); break;
      case 'catch': out = flow.choose(s.balls[0]?.item ?? null); break;
      default: throw new Error(`unknown screen ${s.kind}`);
    }
    if (out?.error) throw new Error(`${s.kind}: ${out.error}`);
  }
  return flow.response;
}

/**
 * Play a preset to the end. `onEvents` sees each batch of events before the next response.
 *
 * @param {string} presetId
 * @param {object} [opts]
 * @param {(events: object[], battle: Battle) => void} [opts.onEvents] also gets the battle, to read its state
 * @param {object} [opts.policy] see autoAnswer
 * @param {number} [opts.maxRequests]
 * @returns {{battle: Battle, events: object[], requests: object[]}}
 */
export function playPreset(presetId, { onEvents, policy, maxRequests = 300 } = {}) {
  const battle = new Battle(configFromSetup(presetById(presetId)));
  let { events, request } = battle.start();
  const all = [...events];
  const requests = [];
  onEvents?.(events, battle);
  for (let n = 0; request && request.kind !== 'end'; n++) {
    if (n > maxRequests) throw new Error(`${presetId}: no end after ${maxRequests} requests`);
    requests.push(request);
    const party = battle.getState().sides[0].party;
    const response = autoAnswer(new CommandFlow(request, { party }), policy);
    ({ events, request } = battle.submit(response));
    all.push(...events);
    onEvents?.(events, battle);
  }
  return { battle, events: all, requests };
}
