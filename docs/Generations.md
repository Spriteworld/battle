# Generation differences

The `generation` is a number (or data's `GEN_N`). Rules that a world may change are [battle features](BattleFeatures.md):
each has a per-generation default, and code reads the feature, never the generation. Everything else below follows the
generation directly.

Every move and ability of Gens 1–3, each with a validity check, is in the generated pages [gen1](gen1/moves.md), [gen2](gen2/moves.md) and
[gen3](gen3/moves.md) ([gen3 abilities](gen3/abilities.md)); [gen4](gen4/abilities.md) and [gen5](gen5/abilities.md) have the abilities only; see [Testing](Testing.md#generation-docs).

## Core rules

| Mechanic | Gen 1 | Gen 2 | Gen 3 | Gen 4+ | Switch |
|---|---|---|---|---|---|
| Damage formula | pokered | pokecrystal | pokeemerald `CalculateBaseDamage` | generic modern | generation |
| Stat stage table | 2/2 … ×4 (cap 999) | same as Gen 1 | 10/10 table | same as Gen 3 | generation |
| Crit chance | from base speed | /256 stage table | 1/16, 1/8, 1/4, 1/3, 1/2 | per-gen tables | `critStages` |
| Special stat | single | split | split | split | generation |
| Abilities | no | no | yes | yes | `abilities` |
| Held items | no | yes | yes | yes | `heldItems` |
| Terastallization | no | no | no | Gen 9+ | `terastallization` |
| Residual damage (psn/brn) | after each move | after each move | end of turn | end of turn | generation |
| Burn damage | 1/16 | 1/8 | 1/8 | 1/8 (1/16 Gen 7+) | `useModernBurnDamage` |
| Paralysis Speed | ×1/4 | ×1/4 | ×1/4 | ×1/4 (×1/2 Gen 7+) | `useModernParalysisSpeed` |
| Sleep turns | 1–7 | 1–6 | 2–5 | 1–4 (1–3 Gen 5+) | `useModernSleepTurns` |
| Confusion self-hit | 1/2 | 1/2 | 1/2 | 1/2 (1/3 Gen 7+) | `useModernConfusionSelfHit` |
| Ability weather | — | — | until replaced | until replaced (5 turns Gen 6+) | `useModernAbilityWeather` |
| Thunder in weather | — (no weather) | never misses in rain | never misses in rain; 50% accuracy in sun | same (Hurricane too) | generation (data `mechanics/accuracy.js`) |
| Weathers | — | rain, sun, sandstorm | + hail | + fog (Gen 4), extremely harsh sunlight / heavy rain / strong winds (Gen 6, primal abilities), snow (Gen 9) | data `weather.js`; snow through `iceWeather`. A battle may start in any of them in any generation (`field.weather`: the map's), and in light fog, wind or volcanic ash, which only a map has |
| Sandstorm Sp. Def | — | — | none | Rock types ×1.5 (Gen 4+) | `useModernSandstormSpDef` |
| Frostbite and drowsy instead of freeze and sleep | no | no | no | no | `legendsStatus` |
| Struggle | can miss | can miss | can miss | never misses | `struggleNeverMisses` |
| Struggle recoil | 1/2 of the damage | 1/4 of the damage | 1/4 of the damage | 1/4 of the user's max HP; Magic Guard doesn't stop it | generation |
| Binding turns | attacks 2–5 times | hurts 2–5 times | hurts 2–5 times | hurts 2–5 times (4–5 Gen 5+) | generation |
| Binding damage | the move's own damage again | 1/16 a turn | 1/16 a turn | 1/16 a turn (1/8 Gen 6+) | generation |
| Blizzard in hail | — | — | normal accuracy | never misses (Gen 4+) | `useModernBlizzard` |
| Hail move / Snow Warning | — | — | hail | hail (snow Gen 9+, where Snowscape takes Hail's place) | `iceWeather` |
| Weather rocks, Safety Goggles, Utility Umbrella | — | — | — | Gen 4 rocks (8 turns), Gen 6 goggles (no sand / hail damage), Gen 8 umbrella (no sun / rain for the holder) | held item's generation |
| 2–5 hit odds | 3/8 3/8 1/8 1/8 | same | same | same (35/35/15/15 Gen 5+) | `useModernMultiHitOdds` |
| Spread moves | — | — | both-foe moves only, ×0.5 | any multi-target move, ×0.75 | `useModernSpreadTargets`, `useModernSpreadMultiplier` |
| Max Spikes layers | — | 1 | 3 | 3 | `useModernSpikes` |
| Move category | by type | by type | by type | per move | `physicalSpecialSplit` |
| Badge boosts | Boulder / Thunder / Soul / Volcano: Atk / Def / Spe / Special ×9/8 on the staged stat | Zephyr / Plain / Mineral / Glacier: Atk / Spe / Def / SpA + SpD, same formula | badges 1 / 3 / 5 / 7: Atk / Spe / Def / SpA + SpD ×1.1 | none | `badgeBoosts` |
| Lightning Rod (doubles) | — | — | draws foes' one-target Electric moves, hit normally | Gen 4: allies' too, hit normally; Gen 5+: allies' too, immune, Sp. Atk +1 | `abilityGen` |
| Ability versions | — | — | Gen 3 | Gen 4 / Gen 5 versions (Static 30%, Gen 5 Sturdy …; [gen4](gen4/abilities.md), [gen5](gen5/abilities.md)) | `abilityGen` |
| Pickup | — | — | 1 in 10 after a win, Emerald table (FRLG: its own) | same tables (later games' tables not modelled) | `pickupTable` |

## Battle formats

Which formats a battle may use is the world's ruleset ([BattleTypes.md](BattleTypes.md#rulesets)); without one, each
generation allows its games' formats:

| Gen 1 | Gen 2 | Gen 3 | Gen 4 | Gen 5 | Gen 6 | Gen 7+ |
|---|---|---|---|---|---|---|
| single | single | single, double | single, double | + triple | + triple, horde | single, double |

`boss`, `raid` and `sextuple` are ours (no generation has them). A ruleset can still allow any format in any
generation. Gens 1–2 then keep their own rules, written for singles: residual damage after each move, the Gen 1
partial-trap lock, and spread moves (Surf, Earthquake …) hitting every target in reach at full damage (no spread
cut, as the Spread moves row says). Nothing in those games says how a multi-slot battle should go, so these
combinations are checked by the fuzz only (every format in Gens 1–3; [Testing.md](Testing.md)).

## Cartridge bugs

`faithfulBugsGen1` (default Gen 1 only) and `faithfulBugsGen2` (default Gen 2 only) reproduce the cartridge bugs;
off gives the intended behaviour. A bug inside a generation's own formula only shows when that formula runs (Focus
Energy needs `critStages: 'gen1'`); the rest apply in any generation when the flag is on.

| Bug | Flag | With the bug | Without |
|---|---|---|---|
| Focus Energy | Gen 1 | quarters the crit chance | ×4 |
| 1/256 miss | Gen 1 | 100% moves miss on a 255 roll | always hit |
| Ghost vs Psychic | Gen 1 | ×0 (any chart) | ×2 |
| Same-type secondary immunity | Gen 1 | a secondary status can't hit a target of the move's type | can |
| Stat byte wrap | Gen 1 | stats over 1023 (e.g. Reflect) /4 wrap to a byte | cap at 255 |
| Leech Seed / Toxic | Gen 1 | Leech Seed on a badly poisoned target uses and raises the Toxic counter | 1/16 |
| Badge stacking | Gen 1 | the player's own stat-up move or a foe's stat-down move boosts every other badge stat again | one boost each |
| Escape overflow | Gen 1 or 2 | (enemy Speed / 4) % 256, so a fast foe is a free escape | no wrap |
| Transformed catch | Gen 1 or 2 | caught as Ditto | keeps its species |
| Catch status | Gen 2 | only sleep / freeze add (+10) | burn / poison / paralysis add 5 |
| Moon Ball | Gen 2 | never boosts | ×4 for Moon Stone evolvers |
| Love Ball | Gen 2 | ×8 for the *same* gender | opposite gender |
| Foresight accuracy | Gen 2 | skips both accuracy stages when evasion ≥ accuracy | ignores only evasion |
| Glacier Badge | Gen 2 | boosts Sp. Def only when the staged Sp. Atk is 206–432 or 661+ | always |

Kept per generation, not toggled (mechanics rather than bugs, or not implemented): Hyper Beam no recharge on a KO,
partial-trap lock, freeze thawed only by Fire, crits ignoring stages (Gen 1) / the Gen 2 crit stage rule, Counter's
Normal/Fighting limit, Gen 1 zero-damage miss, the Fast Ball list, Gen 2's 1/256 fail on "100%" effects (not
implemented), Reflect / Light Screen ×2/3 in doubles.

### Move restriction differences (no flags; handled in the attrs)

| Move | Gen 1 | Gen 2 | Gen 3 | Gen 4 | Gen 5+ |
|---|---|---|---|---|---|
| Disable | Random move with PP, 1–8 turns, works without a last move; counts down on the target's own turns, before confusion | Last move, 2–8 turns (counts down at end of turn) | Last move, 2–5 turns | 3–6 turns | 4 turns, or 5 if the target has already moved |
| Encore | — | 3–6 turns | 3–6 turns | 3–7 turns | 3 turns, or 4 if the target has already moved |
| Taunt | — | — | 2 turns | 3–5 turns | 3 turns, or 4 if the target has already moved |
| Spite | — | 2–5 PP, works at 1 PP | 2–5 PP, fails unless the move has more than 1 PP | always 4 PP, works at 1 PP | same as Gen 4 |

### Residual damage timing (Gen 1/2)

`ResidualPhase` runs right after each side's own action (its move, switch or failed run), skipped once anyone has fainted.

| | Gen 1 (pokered HandlePoisonBurnLeechSeed) | Gen 2 (pokecrystal ResidualDamage) |
|---|---|---|
| Poison / burn | 1/16, text first | 1/8, text first |
| Toxic | 1/16 × counter | 1/16 × counter |
| Leech Seed | 1/16; on a badly poisoned target ×the Toxic counter, which goes up again (the glitch) | 1/8, text after |
| Nightmare / Curse | — | 1/4 each, text after |

Weather, binding damage, Future Sight, Perish Song and the countdowns stay in EndTurnPhase.

### Substitute differences

| | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| Cost | maxHP/4, no minimum; fails only below it, so at exactly 1/4 the user faints | maxHP/4 (min 1); fails at 1/4 or less | same as Gen 2 |
| Blocks | Poison ("It didn't affect X!"), confusion, stat drops only; drain moves hit it | Most status moves aimed at the target; drain moves and Dream Eater miss | Most status moves; Dream Eater "wasn't affected", drain moves hit it |

From Gen 6, sound moves go through a Substitute and leave it up.

### Other move changes from Gen 4

| Move | Gen 4 | Gen 5 | Gen 6+ |
|---|---|---|---|
| Uproar | 3–6 turns | 3 turns | 3 turns |
| Protect in a row | as Gen 3 | halves each time | a third each time |
| Jump Kick, High Jump Kick (miss, or an immune target) | half the damage it would have done, up to half the target's max HP | half the user's max HP | half the user's max HP |
| Spit Up | 100 power a level, no random factor | 100 power a level | same |
| Stockpile | Defense and Sp. Def +1 a level, until Swallow or Spit Up | same | same |
| Charge | also Sp. Def +1 | same | same |
| Growth | Sp. Atk +1 | Attack and Sp. Atk +1, +2 in sun | same |
| Minimize | evasion +1 | evasion +2 | evasion +2 |
| Rapid Spin | also clears Toxic Spikes and Stealth Rock | same | Sticky Web too; Speed +1 from Gen 8 |
| Sheer Cold | 30% | 30% | from Gen 7, 20% unless the user is Ice, and nothing on Ice types |

### Switching move differences

| Move | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| Roar / Whirlwind | Priority 0, no accuracy check. Wild: level check, then "ran away scared!" / "was blown away!" and the battle ends; trainer: "is unaffected!" | Priority −1. Wild: level check, "fled in fear!" / "was blown away!". Trainer: fails unless the user moves last; a random benched Pokémon is dragged out | Priority −6. Suction Cups / Ingrain hold the target; level check in both battle types; wild battles end with no text |
| Teleport | Level check against the foe; "ran from battle!" | Fails while trapped; the player's Pokémon needs the level check, a wild one always escapes | No level check; trapped / bound / rooted fail; Shadow Tag, Arena Trap, Magnet Pull "made it ineffective"; Smoke Ball / Run Away always escape. Gen 8 on: the user switches out instead (`BatonPassPhase`, reason `'pivot'`); only a wild Pokémon flees |
| Baton Pass | — | Passes stat stages and confusion, Focus Energy, Substitute, Mean Look, Curse, Leech Seed, Lock-On, Perish Song | Same, plus Ingrain and Mud / Water Sport |
| Pursuit | — | The hit on a switcher (after "come back!", ×2 damage) is a full turn: paralysis, confusion, accuracy | ×2, no cancel or accuracy checks; a sleeping or frozen pursuer waits for its own turn |
| Beat Up | — | Accuracy for each strike (a miss skips that strike); random factor; a wild Pokémon strikes once with its own stats | One accuracy check; Helping Hand ×1.5; no random factor |

The level check (label `forceOut`): user level ≥ target level always passes. Otherwise Gen 1/2 roll r in [0, sum of
levels] and need r ≥ target level / 4; Gen 3 rolls r in [0, 255] and needs (r × sum >> 8) + 1 > target level / 4.

### Reactive move differences

| Move | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| Counter | Foe's last move must be a damaging Normal/Fighting move (not Counter); returns 2× the last damage any move dealt; ignores immunity; priority −1 | Physical damage taken this turn; foe's last move must be a damaging physical move (not Counter); priority −1 | Physical damage taken this turn from a foe that still has HP; priority −5 |
| Mirror Coat | — | Special counterpart of Gen 2 Counter | Special counterpart of Gen 3 Counter |
| Bide | Stores 2–3 turns, always hits | Stores 2–3 turns, always hits | Stores 2 turns; accuracy and type immunity checked on release |
| Rage | Locks the user into Rage; Attack +1 when hit | Ends when another move is chosen; being hit raises a counter (not Attack), Rage does ×(counter + 1) | Ends when another move is chosen; Attack +1 when hit |

Notes and deferrals:
- Gen 1 Counter reads the foe's last *used* move (`lastMoveId`); pokered reads the last *selected* move. The difference only shows when the foe's move was cancelled.
- Soundproof's Uproar exemption: EndTurn skips Soundproof sleepers when Uproar wakes Pokémon up.
- Conversion 2 has target USER (pokecrystal / pokeemerald: it reads the user's last hit), so the engine never rolls its accuracy; it would only miss against a semi-invulnerable foe in the decomps.
- The full list of moves whose behaviour changes between generations, with a battle test per generation, is data's `GEN_DIFFERENCES` (see Testing.md).
- Doubles: Bide retargets a random foe when its stored attacker is gone; Counter and Mirror Coat hit the recorded attacker wherever it stands, and retarget like any one-target move when it has fainted.

## Abilities (Gen 3+)

Battlers have no ability (`Battler.ability` is null) when the `abilities` feature is off (default Gen 1–2), and
every hook in `src/engine/abilities/abilities.js` then returns straight away. The ability rules are data's
(`data/docs/BattleRules.md`, "Abilities"); the engine runs each hook where pokeemerald does:

| Point in the flow | Hook |
|---|---|
| Battle start: leads in speed order, then pending Intimidate (all battlers) then Trace | `switchIn`, `pendingSwitchIn` |
| Send-out (after Spikes), Roar's dragged-out Pokémon | `switchIn`; Intimidate / Trace wait for `AbilityCheckPhase` (after the action) or the end of `ReplaceFaintedPhase` |
| Switching out (switch, Baton Pass, Roar) | `switchOut` (Natural Cure) |
| After each weather change and switch-in, and after each action | `formCheck` (Forecast) |
| MovePhase canAct, after sleep / freeze | `beforeMove` (Truant); Early Bird counts sleep down by 2 |
| PP use | Pressure: +1 PP per Pressure battler the move aims at (pokeemerald Cmd_ppreduce) |
| After Snatch and the moves that call a move, before the charge step: Self-Destruct, Explosion, Mind Blown, Misty Explosion | `preExplode` on every battler (Damp) |
| Per target, after Magic Coat | `moveBlock` (Soundproof), `statusMoveBlock` stage `beforeSubstitute` |
| After the Substitute check | `statusMoveBlock` stage `afterSubstitute` |
| After the hit roll | `absorb` (status moves here; damaging moves after the first hit's `power` attrs, so Weather Ball / Hidden Power types count); then `statusMoveBlock` stage `afterAccuracy` (Attract) |
| Per hit, after the `hit` attrs | target Synchronize → `afterHit` (contact abilities, Color Change; also for a holder the hit made faint, except Color Change / Cute Charm) → `cureCheck` → attacker Synchronize |
| Per hit, after the target's `afterHit` | `afterAttack` on the attacker (Moxie, Poison Touch, Gen 5 Stench); `afterHit` also gets `crit` and `physical` |
| After "X flinched!" | `afterFlinch` (Steadfast) |
| Inside `ctx.trySetStatus` / `addTag` / `changeStatStages` | `preStatus` / `preTag` / `preStatDrop`; after a foe lowered a stat, `afterStatDrop` (Defiant) |
| End of turn, per battler after Ingrain | `endTurn` (Rain Dish, Shed Skin, Speed Boost, Truant, and the Gen 4 / 5 end-of-turn abilities) |

- **Effective weather:** `ctx.weather` is null while Cloud Nine / Air Lock is on the field. Damage, accuracy,
  turn order, weather damage and Rain Dish all read it; the weather itself still ticks and shows its text.
- **Liquid Ooze vs Leech Seed:** "It sucked up the LIQUID OOZE!", then the seeder takes the drained HP.
- **Speed Boost** skips the end of the turn its holder switched in (`summon.firstTurn`, pokeemerald
  `isFirstTurn`: 2 on switch-in, −1 at each TurnInit).
- **Truant** loafing battlers don't tighten their focus (Focus Punch) or Pursue a switching foe.
- **Synchronize** is held as `summon.synchronize` when another battler sets a status, and runs at move end.
- Traced Intimidate does not activate (Trace sets the ability without a fresh switch-in).

### Gen 4–9 moves

Every move a moveset uses runs, from data's `moves/attrs/modern*.js` and `gen9Effects.js` (data docs/BattleRules.md). Z-Moves and Max Moves are in
no moveset and have no effect (`def.attrs` is null). What the engine adds:

| Mechanic | Where |
|---|---|
| Rooms, Gravity, terrains, Ion Deluge, Fairy Lock | `field.conditions` through `BattleContext.addFieldCondition`; texts in `field/fieldConditionText.js`; `EndTurnPhase` counts them down |
| Stealth Rock, Toxic Spikes, Sticky Web, Healing Wish | `field/entryHazards.js`, as a Pokémon comes in |
| King's Shield and kin, Wide Guard and the other side guards, Psychic Terrain | `moves/guards.js`, asked by `MovePhase` before the hit |
| After You, Quash, Instruct, Round, Ally Switch, Shell Trap | `core/turnControl.js` reorders the queued moves |
| U-turn, Volt Switch, Parting Shot, Flip Turn, Chilly Reception | `BatonPassPhase` with reason `'pivot'` |
| Shed Tail | `BatonPassPhase` with `shedTail`: only the substitute goes to the replacement |
| Revival Blessing | `ReviveChoicePhase`, a `switch` request with reason `'revive'` |
| Last Respects, Rage Fist | `ctx.faintCount` (counted in `FaintPhase`); `battleData.timesHit` |
| Salt Cure, Syrup Bomb, Glaive Rush, Dragon Cheer | volatiles, in `EndTurnPhase`, `MovePhase` and `moves/damage.js` |
| Heal Block, Gravity, Throat Chop, Belch, Gigaton Hammer / Blood Moon twice running | `moves/restrictions.js` |
| Sky Drop | the target gets `SKY_DROPPED`; its command is locked and `MovePhase` skips its turn |

### Gen 4 and Gen 5 abilities

All 47 Gen 4 and 41 Gen 5 abilities run. Gen 4+ species bring them from their own generation on; a spec's `ability`
or team text can also give one in an earlier generation (a passive can't: it needs the `abilityGen` feature to reach it). Data holds the attrs and formulas
(data docs/BattleRules.md, "Gen 4 and Gen 5 abilities"); the engine feeds them and handles the rest. The damage
abilities apply their multipliers at the matching step of the Gen 3 formula. Tests: `abilities/gen45.test.js`
(engine glue) and data's `abilities/gen45Abilities.test.js`; [gen4/abilities.md](gen4/abilities.md) and
[gen5/abilities.md](gen5/abilities.md) list every ability with its checks.

- **Mold Breaker, Turboblaze, Teravolt:** announced on switch-in. While the holder's move runs, the targets'
  ignorable abilities (`Mechanics.IGNORABLE_ABILITIES`) don't run (`runAbility`'s `moldBreaker`): Volt Absorb,
  Soundproof, Sturdy, Magic Bounce, the status and stat-drop immunities … The damage formula drops them too.
- **Turn order:** Prankster (+1 priority for status moves; `abilityPriority`), Stall (moves last in its priority
  bracket), Quick Feet, Unburden (Speed ×2 after the item is used or lost), Slow Start (Attack and Speed halved for
  five turns), Sand Rush.
- **MovePhase:** Normalize makes the holder's moves Normal; Magic Bounce reflects status moves as Magic Coat does
  ("bounced back by MAGIC BOUNCE!"); No Guard hits a target in the sky or underground; Gen 5 Sturdy holds at 1 HP
  after a hit from full HP ("endured the hit!"); Storm Drain draws one-target Water moves from any battler but the
  user (Lightning Rod's targeting); Analytic sees whether the user moves last; Iron Fist and Sheer Force get the
  move's flags.
- **BattleContext:** Magic Guard takes only a move's direct damage; Simple and Contrary change every stat change;
  Infiltrator ignores Safeguard and Mist (screens in the damage formula); Unburden is set when the item goes.
- **EndTurnPhase:** Poison Heal heals maxHP/8 instead of taking poison damage (the Toxic counter still climbs);
  Heatproof halves burn damage; weather damage skips a battler whose ability blocks it (Ice Body, Snow Cloak,
  Sand Veil from 4, Sand Force / Sand Rush, Overcoat, Magic Guard).
- **Held items:** `itemWorks(battle, battler)`: no item works under Klutz (nor Embargo or Magic Room), and no Berry works while an opponent has
  Unnerve ("X makes its foes too nervous to eat BERRIES!"). Gluttony eats pinch Berries at half HP.
- **Illusion:** the holder takes the last able party member's name until a damaging hit breaks it ("X's illusion
  wore off!"). The battler name reads `VOLATILE.ILLUSION`.
- **Known gaps:** Multitype's typing from a Plate isn't modelled (Plates aren't held items here; Arceus has the type of the forme it is
  given); Illusion
  changes the name only, not the scene's sprite; Order Up is a plain hit (no Commander); Stellar Tera Starstorm
  hits one foe in doubles; Zen Mode changes Darmanitan's types, not its stats.

### Gen 6+ abilities

Of the abilities added later, only four run (data `abilities/laterAbilities.js`): Desolate Land, Primordial Sea and
Delta Stream (Gen 6), which bring extremely harsh sunlight, heavy rain and strong winds and end them when the last holder
leaves, and Slush Rush (Gen 7).

## Held items (Gen 2+)

Battlers hold nothing (`Battler.item` is null) when the `heldItems` feature is off (default Gen 1). The item rules are data's (`data/docs/BattleRules.md`,
"Held items"); `src/engine/items/heldItems.js` runs each hook where the decomps do:

| Point in the flow | Gen 2 (pokecrystal) | Gen 3 (pokeemerald) |
|---|---|---|
| Battle start / send-out | — | `switchIn` (White Herb, Amulet Coin); leads in speed order |
| Before each turn's commands | `switchIn` for everyone on the field (Berserk Gene, Amulet Coin) | — |
| After each action (`AbilityCheckPhase`) | — | `endTurn` with `moveTurn` for battler 0 only (status berries) |
| After each move | `moveEnd` for all (status / confusion berries); no Choice Band | `afterMove` (Choice lock), `moveEnd` for all, then `afterDamage` (King's Rock, Shell Bell) |
| A hit that would KO | Focus Band after Endure | Focus Band after Endure (also Future Sight) |
| End of turn | after Perish Song, player first: Leftovers for each, Mysteryberry for each, then HP / status / confusion berries for each | ENDTURN_ITEMS1 after the ability (Leftovers, Leppa, HP and pinch berries), ENDTURN_ITEMS2 after Yawn |

From Gen 4 the damage items follow the later rules (type boosters 20% on power, Light Ball on both attacking stats, Soul
Dew on Psychic and Dragon moves from Gen 7) and Sitrus Berry heals a quarter of max HP, held or from the bag.

Gen 3 HP berries act only at the end of the turn, never right after the hit. A Choice Band holder can only pick
its locked move (request `reason: 'choice'`) while it holds the band and knows the move; Trick / Thief clear the
lock.

## Bag items

Rules are data's (`data/docs/BattleRules.md`, "Bag items"); `src/engine/items/bagItems.js` applies them in
`ItemPhase`, which runs before any move.

| | Gen 1 (pokered) | Gen 2 (pokecrystal) | Gen 3 (pokeemerald) |
|---|---|---|---|
| Battle text | X items: "RED used X ATTACK!"; medicine shows only its result | X items, Dire Hit, Guard Spec, Poké Doll: "RED used the X ATTACK." | No "used" line (the bag prints the result); escape items: "RED used the POKé DOLL." |
| HP text | "MEW recovered by 20!" / "is revitalized!" | "MEW recovered 20HP!" / "is revitalized." | "MEW's HP was restored by 20 point(s)." |
| X stat at +6 | used up, "Nothing happened!" | used up, won't-rise text | refused |
| Dire Hit / Guard Spec / X Accuracy already set | used up | refused | refused |
| X Accuracy | flag: no accuracy roll | flag: no accuracy roll | +1 accuracy stage |
| Guard Spec | Mist volatile | Mist side condition (5 turns) | Mist side condition (5 turns), "Ally became shrouded in MIST!" |
| Full Heal | status only | status and confusion | status and confusion |
| Escape items | Poké Doll | Poké Doll | Poké Doll, Fluffy Tail |

## Catching

Formulas are data's (`mechanics/catch.js`; `data/docs/BattleRules.md`); `CapturePhase` throws the ball.

| | Gen 1 (pokered) | Gen 2 (pokecrystal) | Gen 3 (pokeemerald) |
|---|---|---|---|
| Roll | Rand1 vs catch rate, then W vs Rand2 | one Random (0–255) ≤ the final rate | four shake checks (0–65535) |
| Wobbles on a miss | from Z (0–3); 0 = "You missed the POKéMON!" | up to 3 WobbleProbabilities checks | the checks passed (0–3) |
| Status | sleep / freeze 25, others 12 off Rand1 | sleep / freeze +10 only (BRN/PSN/PAR bug, `faithfulBugsGen2`) | sleep / freeze ×2, PSN/BRN/PAR ×1.5 |
| Balls | Poké, Great, Ultra, Master | + Kurt's Apricorn balls (Moon / Love Ball bugs with `faithfulBugsGen2`) | + Net, Dive, Nest, Repeat, Timer, Luxury, Premier |
| Transformed Pokémon | caught as Ditto (bug flag) | caught as Ditto (bug flag) | keeps its species |
| Text | "All right! X was caught!" | "Gotcha! X was caught!" | "Gotcha! X was caught!" |
| Critical capture | never | never | only with the `criticalCapture` [battle feature](BattleFeatures.md) (mainline: Gen 5+) |

**Critical capture** (the `criticalCapture` battle feature; mainline Gen 5+): before the shake checks, a Random (0–255)
below ⌊min(255, modified rate) × multiplier ÷ 6⌋ makes the throw critical. The multiplier follows the species caught
(`player.caughtCount`): more than 600 ×2.5, 450 ×2, 300 ×1.5, 150 ×1, 30 ×0.5, else 0; the Catching Charm
(`player.catchingCharm`) doubles it. A critical throw makes one shake check and shows one wobble whether it catches
or not. Gen 1/2 catch with one roll; with the feature on they use the gen's catch rate (Gen 2: the final rate) as the
odds for the critical roll and for one Gen 3-style shake check (1048560 / √√(16711680 / rate)).

## Gen 3 type matchups

The table order follows pokeemerald `gTypeEffectiveness`. Rows after the Foresight marker (Normal/Fighting → Ghost) are skipped while Foresight is active.
