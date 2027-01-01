# Architecture

## Layers

```
@spriteworld/data (../data)   rules: species, MoveDefs + attrs, abilities + attrs, held items,
                                      per-gen mechanics, enums, ctx port typedef
src/engine/                           state + orchestration: Battle, PhaseQueue, phases, Battler, BattleContext
                                      (tags, weather, side/slot conditions), items, AI, EventLog, BattleRng
                                      (renderer-free, deterministic)
src/scenes/                           Phaser BattleScene: replays events with animations, collects input
                                      (see Scene.md)
  battle/                             the battle screen's widgets and pure modules (layout, viewState,
                                      eventSteps, commandFlow, WeatherView, fieldFx …)
  party/                              party and summary screens, shared with character's pause menu
                                      (SharedPartyUI.md)
  ui/                                 UI kit: Window, Menu, MessageBox, Tooltip, themes (UI.md)
  input/, audio/, assets/             InputController and pointer, volume, preload
  evolution/, EvolutionScene.js       the evolution sequence
src/dev/                              harness page (harness/), UI gallery (gallery/), Showdown replay page (showdown/),
                                      Phaser dev page (main.js)
                                      (TestHarness.md)
```

## Engine

| File | Role |
|---|---|
| `Battle.js` | Facade: `start()`, `submit(response)`, `getState()`, `serialize()`, `setController()` (hand a player trainer to the AI or back; `trainer:controller`), `swapMoves()`, `Battle.replay()`. Owns rng, log, queue, field; runs the phase loop |
| `ScriptedBattle.js` | A Battle that answers its own requests from a script ([Integration.md](Integration.md)) |
| `config.js` | `normalizeConfig`: validates a BattleConfig and fills defaults |
| `core/PhaseQueue.js` | Phase tree (below) |
| `core/Phase.js` | `start(battle)` / `resume(battle, response)`; returning `{ request }` suspends |
| `core/BattleRng.js` | Seeded streams `battle`, `ai`, `gen`; labelled rolls; `force(label, …)` for tests |
| `core/BattleContext.js` | data's ctx port over Battle: damage/heal/status/stages/tags/weather/messages, each emitting its event; labelled rng; queues FaintPhase on 0 HP |
| `field/BattlerView.js` | Read-only getters handed to attrs (`viewOf(battler)`, cached) |
| `core/EventLog.js` | `{ seq, turn, type, …payload }` events; `drain()` for the renderer |
| `field/Battler.js` | Runtime Pokémon built from a spec; stats via data `calcStat(…, generation)` |
| `field/BattleSide.js`, `BattleField.js` | Party + active slots, sized per side from data's `FORMAT_LAYOUT` (`config.layout`); battlerIndex = slot·2 + side, decoded only by `sideOfIndex` / `slotOfIndex` / `positionOf` (defined in data's `battleEnums.js`, re-exported here). Field order (slot by slot, player first: pokeemerald's battler-id loops) is `byFieldOrder` / `compareFieldIndex`; Gen 2's player-first order is `byPlayerFirst`. Every "each battler in turn" loop and position tie-break uses them |
| `core/eventPositions.js` | `withPositions(payload)`, called by `Battle.emit`: adds `side` / `slot` (and `targetSide` …, `targetPositions`) for each battler an event names |
| `core/turnControl.js` | Moves that change the turn: After You, Quash, Round and Shell Trap reorder queued moves, Instruct, Ally Switch |
| `moves/restrictions.js` | Why a move can't be chosen (pokeemerald CheckMoveLimitations): command menu, AI, Struggle check |
| `moves/targeting.js` | Choosable targets (request) and target resolution at execution, Gen 3 retargeting |
| `moves/guards.js` | What shields a target: Protect and its kin, Wide Guard and the other side guards, Psychic Terrain |
| `moves/damage.js` | Builds data's `DamageInput`, rolls crit and the random factor, calls `calcMoveDamage` |
| `abilities/abilities.js` | Ability dispatch (Gen 3+): `runAbility(battle, hook, battler, params)` over data's `applyAbAttrs`, plus the switch-in / switch-out / pending (Intimidate, Trace) / form (Forecast) / cure checks and `weatherSuppressed` (Cloud Nine). Hook timing table in Generations.md |
| Weather | `BattleContext.setWeather` (a primal weather blocks any other: data `weatherChangeBlocked`; emits `weather:set`); `EncounterPhase` prints the starting weather's line; `EndTurnPhase.weather` (countdown, `weather:tick` / `weather:end`, sandstorm / hail damage, Safety Goggles); `MovePhase` (data `primalWeatherBlocksMove`); `abilities.js` `tryClearPrimalWeather` (after a switch-out or faint) and `weatherSuppressed`. Rules and families are in data's `weather.js` |
| `field/passives.js` | PokeRogue passives: `initPassives(battle)` gives each party Pokémon its passive (`options.extras.passives`, bosses always); `runAbility` then runs a hook for the ability and the passive ([BattleTypes.md](BattleTypes.md#passives)) |
| `phases/AbilityCheckPhase.js` | Queued after each Gen 3+ action: pending Intimidate / Trace, battler 0's held item, then Forecast |
| `ai/` | AI on the `ai` stream ([AI.md](AI.md)): `presets.js` (presets and flags), `EnemyAI.js` (switch → item → move, move and target picks), `moveScoring.js`, `modernMoves.js` (scores for Gen 4+ moves), `switching.js` (matchup switching and replacements), `trainerItems.js` (pokeemerald ShouldUseItem) |
| `text/messages.js` | English message templates (Gen 3, with Gen 1/2 wording keys) and battler naming ("Wild X" / "Foe X") |
| `phases/` | Encounter, TurnInit, Command, EnemyCommand, TurnStart, Terastallize, Move, Item, Capture, Shift, Switch, BatonPass (and pivot moves), AttemptRun, WildFlee (roamers), Residual (Gen 1/2), AbilityCheck (Gen 3+), Faint, Exp, BossBoost, EndTurn, ReplaceFainted, FaintSwitch, ShiftOffer, RaidCatch, Safari (a whole Safari Zone turn), BattleEnd |
| `items/` | `heldItems.js` (held-item hooks over data's attrs), `bagItems.js` (bag items used in battle), `bag.js` (the player's bag counts), `eatBerry.js` (a berry eaten out of turn) |
| `field/bossSegments.js`, `field/raid.js` | Boss HP segments and raid rules ([BattleTypes.md](BattleTypes.md)) |
| `field/entryHazards.js`, `fieldConditionText.js`, `faintRecord.js`, `trainerLines.js` | Entry hazards on a switch-in; the field conditions' texts; the result's `faints`; the enemy trainer's own lines |
| `field/MoveSlot.js`, `moves/substitute.js`, `core/BattleError.js` | A move with its PP; Substitute's damage soak; the error thrown on a bad config or response |
| `testing/` | BattleHarness, fuzz helpers, golden tests |

## Phase queue

A stack of levels (PokeRogue `phase-tree.ts`). Starting a phase opens a child level; whatever the phase
adds (`add`, `addFirst`) runs before its next sibling. `addDeferred` appends to the base level.
`clear()` drops everything (used when the battle ends).

```
base: [TurnStart, EndTurn]
TurnStart adds MoveA, MoveB → MoveA adds Faint
order: TurnStart, MoveA, Faint, MoveB, EndTurn
```

When the queue is empty and the battle is not over, `Battle` queues a new `TurnInitPhase`, or ends the battle
as a `draw` once `options.maxTurns` is reached.

## Turn flow

```
TurnInit (triples auto-centre; turn++, reset turn data; a Safari battle queues Safari instead of the rest)
  → Command (suspends: request 'commands')
  → EnemyCommand (AI)
  → TurnStart (orders every action with Mechanics.orderActions: run / switch / item / ball get NON_MOVE_PRIORITY,
               a shift or a roamer's flight priority 0, moves their own; Quick Claw; Trick Room; Stall; "tightening its focus" for Focus Punch users;
               Gen 2+ clears Rage unless Rage was chosen; queues AttemptRun / Item / Capture / Switch / Shift / WildFlee / Move,
               each followed by Residual (Gen 1/2) or AbilityCheck (Gen 3+), then EndTurn; fight commands with
               `terastallize` queue Terastallize phases, fastest first, after the switches and items and before
               the first move)
      Move → (Faint)…
  → EndTurn (side conditions, Wish; weather; per battler: Sea of Fire, Grassy Terrain, Aqua Ring, Ingrain, abilities, items, Leech Seed,
             poison/toxic, burn, frostbite, Nightmare, Curse, Salt Cure, binding, Uproar, Disable, Encore, Lock-On/Charge, Taunt, Yawn, items again, Gen 2 thaw;
             Future Sight (Gen 2: first of all), Perish Song, Octolock, Syrup Bomb; rooms, Gravity and terrains count down;
             Gen 2 items; clear turn tags. Gen 1/2 do poison, burn, Leech Seed, Nightmare and Curse
             in Residual after each action instead)
  → ReplaceFainted (turn:end; refill empty slots: FaintSwitch for the player, AI send-out for trainers (after ShiftOffer with battle style SHIFT); repeats, without `turn:end`, until no fillable slot is empty, since a replacement can faint to Spikes)
```

Locked battlers (CHARGING, RAMPAGE, ROLLOUT, RECHARGING, UPROAR, BIDE; Gen 1 RAGE; held by SKY_DROPPED) get no slot in the command request; `lockedCommand` repeats
their last command. A trapped (BOUND/TRAPPED) battler gets no switch options and `canRun: false`.

## MovePhase

```
canAct: sleep (Early Bird) → freeze (thaw roll / thawing move) → Truant → (Gen 1: held by Wrap) → recharge → flinch → Disable →
        Taunt → Heal Block / Gravity / Throat Chop → Imprison → confusion (self-hit; Gen 1 checks Disable here) →
        paralysis → unidentified ghost → infatuation
Bide's later turns ("storing energy" / "unleashed energy!" + 2× stored damage) end the phase here
resolve targets (Pressure reads them)
Focus Punch after being hit: PP, "lost its focus", end
"X used Y!" → PP (not on locked turns) → Snatch → call attrs (Metronome …: run the called move instead) →
  Powder → primal weather → Damp (Self-Destruct / Explosion) → charge attrs (stop if charging) → move:use
per target: use attrs (Future Sight …) → Magic Coat / Magic Bounce → Soundproof / early status-move ability blocks → Substitute → guards (Protect …) →
  semi-invulnerable → accuracy attrs → hit roll →
  status move: absorb abilities → Attract block → hit attrs ("But it failed!" if none applied) → move-end abilities
  damaging:   hits attrs → per hit: power attrs (first hit: absorb abilities) → damage attrs or formula →
              damage → messages → Fire thaws → hit attrs → move-end abilities (Synchronize, contact, cures)
per target after damage: Rage building (MOVEEND_RAGE), Destiny Bond, Grudge
afterMove attrs (recoil, recharge, rampage, explosion)
```

`recordHit` keeps the damage records each move hit leaves: `turn.lastHitBy`/`hitBy` (Revenge),
`turn.moveDamage` (`{physical, physicalBy, special, specialBy}`; Counter, Mirror Coat, Focus Punch;
physical/special by type in Gen 1–3), the BIDE tag's stored damage and attacker, and
`battle.lastMoveDamage` (Gen 1 Counter). Counter / Mirror Coat aim at the battler in their record.

`FaintPhase` checks for the end of the battle once no other faint is queued: both sides out is a draw
(pokeemerald `B_OUTCOME_LOST | B_OUTCOME_WON`).

## Request/submit loop

A phase that needs input returns `{ request }`; `Battle` stores it as pending and returns it with the
drained events. `submit(response)` calls that phase's `resume`, which validates first and throws
`BattleError` without changing state when the response is invalid. Accepted responses are appended to
`commandLog`, so `Battle.replay(config, commandLog)` rebuilds the battle exactly.

## RNG

All randomness goes through `BattleRng`. Each roll has a label (`accuracy`, `crit`, `damageRoll`,
`turnOrder`, `escape`, `target`, `aiMove`, `aiTarget` …). data/ mechanics receive `rng.port(label)`, an
`{ int, chance }` object. AI uses the `ai` stream, so changing AI never shifts battle rolls. Forced
values (tests) do not advance the stream.

## Battler state lifetimes

- persistent: hp, status, PP (returned in `BattleResult.party`)
- `summon`: stat stages, volatile tags, form, `firstTurn`, pending ability (reset on switch-in/out)
- `turn`: per-turn flags and damage records (reset by TurnInit): `acted`, `cancelled`, `hitBy`, `moveDamage`
- `battleData`: per-battle: `participated` (EXP), `knockedOff`, `usedItem` (Recycle), `ateBerry` (Belch), `timesHit` (Rage Fist), `leveledUp`, `expGained`, `faint` (the result's `faints`)

## Scene pipeline

```
engine Battle ──events──▶ eventSteps.stepsForEvent ──▶ BattleScene step player (text, HP/EXP tweens, sprites, sounds)
       ▲                          │
       │                    viewState.applyEvent (what is on screen)
       └──response── CommandFlow (request → screens → response) ◀── Menu / FightMenu / PartyScreen ◀── InputController
```

The scene only draws; every decision (what a request offers, what a step shows, where a box goes) is a pure module
under `src/scenes/battle/` with its own tests. See [Scene.md](Scene.md).

## The game

character runs battles on this engine since M12 (2026-12-03): `../character/docs/BattleWiring.md`, and
[Integration.md](Integration.md) "The character side".
