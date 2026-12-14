import { Battle } from '../../engine/index.js';
import { battlerToMonView } from '../../scenes/party/monView.js';
import { parseTeam } from '../harness/showdownTeam.js';

// ─── Gallery fixtures ───────────────────────────────────────────────────────
// The parties the UI gallery (gallery.html, docs/TestHarness.md#ui-gallery) shows, as Showdown team text. Each is
// turned into mon views the way the battle does it: the engine builds the battlers (stats, IVs, EXP, Pokérus) and
// `battlerToMonView` converts their views, so the screens get exactly what they get in a battle.

/** One team line per Pokémon: name, level, Showdown extras ('Shiny: Yes', 'Status: par' …) and a move. */
const team = rows => rows.map(([name, level, move, extra = '']) => `${name}\nLevel: ${level}\n${extra ? `${extra}\n` : ''}${move}`)
  .join('\n\n');

/**
 * The gallery's teams, by id.
 *
 * - `sizes`: tiny (Diglett, Magnemite, Natu) and huge (Wailord, Steelix, Rayquaza) Pokémon side by side, for the
 *   party icons and the summary's front sprite at both ends of the size range; male, female and genderless; Wailord
 *   and Natu shiny.
 * - `status`: status badges and Pokérus marks: an infected lead with no status (the PKRS pill in the status slot),
 *   PAR + infected (both pills), PSN + cured (the face after the badge), BRN, SLP + cured and a fainted Slakoth.
 * - `moves`: up to four moves of mixed types and categories, a level 100 and a level 1, a held item; the lead's PP
 *   run from empty to full (`PP_LEFT`), for the PP colours, and it has EVs, an OT name and ID, a ball and where it
 *   was met (`SPEC_EXTRA`), for the INFO page's OT/ line and trainer memo.
 */
export const GALLERY_TEAMS = Object.freeze({
  sizes: team([
    ['Diglett (M)', 10, '- Scratch'], ['Wailord (F)', 50, '- Water Gun', 'Shiny: Yes'], ['Magnemite', 5, '- Tackle'],
    ['Steelix (M)', 50, '- Tackle'], ['Natu (F)', 15, '- Peck', 'Shiny: Yes'], ['Rayquaza', 70, '- Twister'],
  ]),
  status: team([
    ['Treecko (M)', 12, '- Pound', 'Pokerus: Infected'], ['Pikachu (F)', 10, '- Thunder Shock', 'Status: par\nPokerus: Infected'],
    ['Zigzagoon (M)', 8, '- Tackle', 'Status: psn\nPokerus: Cured'], ['Wingull (F)', 9, '- Growl', 'Status: brn'],
    ['Spheal (M)', 11, '- Powder Snow', 'Status: slp\nPokerus: Cured'], ['Slakoth (F)', 7, '- Scratch', 'HP: 0'],
  ]),
  moves: team([
    ['Gardevoir (F) @ Leftovers', 100, '- Psychic\n- Thunderbolt\n- Calm Mind\n- Shadow Ball', 'EVs: 4 HP / 252 SpA / 252 Spe'],
    ['Salamence (M)', 55, '- Dragon Claw\n- Flamethrower\n- Aerial Ace\n- Earthquake'],
    ['Gengar (M)', 42, '- Shadow Punch\n- Sludge Bomb\n- Hypnosis\n- Dream Eater'],
    ['Tyranitar (F)', 1, '- Crunch\n- Rock Slide\n- Dragon Dance'],
  ]),
});

/** Stored-Pokémon fields the Showdown text can't carry (OT, ball, met level and place), by team and party position. */
const SPEC_EXTRA = Object.freeze({
  moves: { 0: { tid: 42, otName: 'RED', ball: 'GREAT_BALL', metLevel: 5, metLocation: 'ROUTE 102' } },
});

/** PP left per move, by team and party position (the rest are full). */
const PP_LEFT = Object.freeze({ moves: { 0: [0, 2, 9, 20] } });

/** The opponent the fixture battle needs (never shown). */
const OPPONENT = 'Pidgey\nLevel: 5\n- Growl';

/**
 * The mon views of a gallery team.
 *
 * @param {string} id a `GALLERY_TEAMS` key
 * @param {number} [generation]
 * @returns {import('../../scenes/party/monView.js').MonView[]}
 */
export function galleryParty(id, generation = 3) {
  const text = GALLERY_TEAMS[id];
  if (!text) throw new Error(`No gallery team "${id}" (${Object.keys(GALLERY_TEAMS).join(', ')})`);
  const battle = new Battle({
    generation, seed: 1,
    player: { party: parseTeam(text, { generation }).map((spec, i) => ({ ...spec, ...SPEC_EXTRA[id]?.[i] })) },
    enemy: { party: parseTeam(OPPONENT, { generation }) },
  });
  const left = PP_LEFT[id] ?? {};
  return battle.getState().sides[0].party.map((v, i) => {
    const mon = battlerToMonView(v, generation);
    left[i]?.forEach((pp, k) => { if (mon.moves[k]) mon.moves[k].pp = Math.min(pp, mon.moves[k].maxPp); });
    return mon;
  });
}

/**
 * The engine battler views of every gallery Pokémon (for the asset preloader, which reads `battle.getState()`).
 *
 * @param {number} [generation]
 * @returns {{sides: {index: number, party: object[]}[]}}
 */
export function galleryState(generation = 3) {
  const party = Object.keys(GALLERY_TEAMS).flatMap(id => galleryParty(id, generation));
  return { sides: [{ index: 0, party }] };
}
