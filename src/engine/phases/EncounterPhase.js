import Phase from '../core/Phase.js';
import { battleStartAbilities } from '../abilities/abilities.js';
import { battleStartItems } from '../items/heldItems.js';
import { WEATHER_TEXT } from '../text/messages.js';

/**
 * Opens the battle: intro text and the leads of both sides. With several trainers on the player's side each slot's
 * lead is its own trainer's first Pokémon able to battle. A battle that starts in weather (`field.weather`, the
 * overworld's) says so once the leads are out, before the switch-in abilities. In a Safari
 * battle the player sends nothing out, so no ability or item has anyone to act on. A Pokémon Tower ghost
 * (`config.ghost`) can't be identified, or the SILPH SCOPE shows what it is before the player sends anything out.
 */
export default class EncounterPhase extends Phase {
  static key = 'Encounter';

  start(battle) {
    const { player, enemy } = battle.field;
    battle.emit('battle:start', {
      generation: battle.generation, format: battle.format, battleType: battle.type,
      layout: { player: player.slots.length, enemy: enemy.slots.length },
      sides: battle.field.sides.map(s => ({
        index: s.index, name: s.name, wild: s.wild, partySize: s.party.length - (s.wildPartner ? 1 : 0),
        ...(s.tagOwners ? { trainers: s.trainers.map(({ id, name, controller }) => ({ id, name, controller })) } : {}),
      })),
      ...(battle.safari ? { safari: { balls: battle.safari.balls } } : {}),
      ...(battle.ghost ? { ghost: { ...battle.ghost } } : {}),
    });

    const enemyLeads = leads(enemy);
    if (enemy.wild) {
      const names = enemyLeads.map(([, i]) => enemy.party[i].name);
      // A horde has its own line (our text: no Gen 1–3 game has hordes).
      const key = battle.ghost ? 'ghostAppeared' : names.length > 2 ? 'wildHordeAppeared' : names.length > 1 ? 'wildAppearedDouble' : 'wildAppeared';
      battle.message(key, { pokemon: names[0], pokemon2: names[1] });
      enemyLeads.forEach(([slot, p]) => battle.sendOut(enemy, slot, p, { silent: true, deferAbilities: true }));
      if (battle.ghost) ghostOpening(battle, enemy.party[0]);
    } else {
      battle.message('trainerWantsToBattle', { trainer: enemy.name ?? 'TRAINER' });
      enemyLeads.forEach(([slot, p]) => battle.sendOut(enemy, slot, p, { deferAbilities: true }));
      const { wildPartner } = enemy;
      if (wildPartner) {
        battle.message('wildJoinedTrainer', { pokemon: wildPartner.name });
        battle.sendOut(enemy, 1, wildPartner.partyIndex, { silent: true, deferAbilities: true });
      }
    }
    if (!battle.safari) leads(player).forEach(([slot, p]) => battle.sendOut(player, slot, p, { deferAbilities: true }));
    // The weather the battle starts in, before any ability can change it (pokeemerald TryDoEventsBeforeFirstTurn:
    // ABILITYEFFECT_SWITCH_IN_WEATHER, then the switch-in abilities). Said even under Cloud Nine / Air Lock.
    const weather = battle.field.weather;
    if (weather && WEATHER_TEXT[weather]) battle.message(WEATHER_TEXT[weather][3]);
    if (battle.safari) return;
    // Switch-in abilities in speed order, then Intimidate / Trace (pokeemerald TryDoEventsBeforeFirstTurn).
    battleStartAbilities(battle);
    // Then switch-in items in turn order (White Herb, Amulet Coin).
    battleStartItems(battle);
  }
}

/** pokefirered STRINGID_INTROMSG's second page without the SILPH SCOPE, BattleScript_SilphScopeUnveiled with it. */
function ghostOpening(battle, ghost) {
  if (battle.ghostVeiled) {
    battle.message('ghostCantId');
    return;
  }
  battle.message('silphScopeUnveiled');
  ghost.disguised = false;
  battle.emit('ghost:unveil', ghost.view());
  battle.message('ghostWas', { pokemon: ghost.name });
}

/** `[slot, partyIndex]` for each slot's lead: the first member able to battle (its trainer's, with several). */
function leads(side) {
  const out = [];
  const picked = new Set();
  side.slots.forEach((_, slot) => {
    const b = side.benchable(slot).find(m => !picked.has(m.partyIndex));
    if (!b) return;
    picked.add(b.partyIndex);
    out.push([slot, b.partyIndex]);
  });
  return out;
}

