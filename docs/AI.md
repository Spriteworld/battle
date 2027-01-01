# Battle AI

How the engine picks commands for every battler it plays: enemy trainers, wild Pokémon, bosses, and player-side
trainers whose controller is `ai` (raid partners, or a player who dropped out). The code is in `src/engine/ai/`.

| File | What it does |
|---|---|
| `presets.js` | `AI_PRESETS`, `AI_FLAGS`, `resolveAi(preset, aiFlags)` → `AiSpec` |
| `EnemyAI.js` | `aiFor`, `aiForSlot`, `chooseCommand` (switch → item → move), `aiTerastallizes`, `pickMove`, `pickTarget`, `aiReplacement` |
| `moveScoring.js` | `scoreMoves`: a score for each usable move and each target it can be aimed at |
| `modernMoves.js` | `modernMoveValue`: the worth of Gen 4+ moves `moveScoring.js` can't read off their attrs |
| `switching.js` | `matchupScore`, `switchCommand`, `chooseReplacement` |
| `trainerItems.js` | `aiItemType`, `normalizeTrainerItems`, `trainerItemCommand` (pokeemerald ShouldUseItem) |

Every roll uses the `ai` rng stream, so changing the AI never shifts a battle roll (damage, crits, accuracy). The
labels are `aiMove`, `aiTarget`, `aiDeviation` and `aiSwitch`, and tests can `rng.force()` any of them.

## Configuring it

```js
enemy: {
  name: 'ROXANNE', party: [...],
  ai: 'gym_leader',                 // a preset (default 'random')
  aiFlags: ['-switching', 'boss'],  // add flags, or remove them with a leading '-'
  items: ['hyper_potion', 'x_defend'], // trainer battles only: up to 4 items (see "Trainer items")
}
player: { trainers: [{ id: 'npc', party: [...], controller: 'ai', ai: 'smart', aiFlags: [] }] }
```

An unknown preset or flag is a `BattleError` that lists the valid ones. The character project passes the trainer's
`use-ai` value (character `src/data/aiTypes.js`) as `enemy.ai`.

## Presets

A preset sets how a move is picked from the scored list (`pick`) and which flags are on.

| Preset | Pick | Flags |
|---|---|---|
| `random` (default) | `random`: any usable move at a random foe (no scoring) | — |
| `wild` | `random` | — |
| `smartRandom` | PokeRogue SMART_RANDOM: walk the moves best first, moving on to the next with 3/8 each time | checkBadMove |
| `smart` | PokeRogue SMART: move on to the next move only while its score has the same sign and `int(100) < round(next / current × 50)` | checkBadMove, switching, items |
| `gen_1` | deviation 0.5 | checkBadMove, items, typeBug |
| `gen_2` | deviation 0.4 | checkBadMove, items |
| `gen_3` … `gen_8`, `trainer` | deviation 0.3 | checkBadMove, switching, items |
| `gym_leader` | deviation 0.1 | the above + tryToFaint, boss |
| `elite_four`, `champions` | deviation 0 | the above + tryToFaint, boss |

**Deviation** is the trainer-class ladder: the best-scored move, except with chance `deviation` (label
`aiDeviation`) any usable move. The game's deviations are gen_1 0.5, trainer 0.3, gym_leader 0.1 and
elite_four / champions 0; gen_2 and gen_3 … gen_8 are ours. Equal scores keep move-slot order.

## Flags

| Flag | Effect |
|---|---|
| `checkBadMove` | A move that would fail or do nothing scores `BAD` (−100): a type or ability immunity, status on a statused foe, a stat already at ±6, Mist, a Substitute already up … |
| `tryToFaint` | A move that KOs at its lowest roll gets +100 × accuracy (+20 more with priority) |
| `switching` | Switch to a better matchup (trainer battles), and pick replacements by matchup |
| `items` | Use the trainer's `enemy.items` |
| `typeBug` | pokered's AI type check (data `gen1AiTypeEffectiveness`): only the first matching chart row is read, so the AI misjudges Ice on Water/Flying and the like. Damage itself is still right |
| `boss` | Switch at 2× the active Pokémon's matchup instead of 3× |

## Choosing a command

`chooseCommand(battle, battler)`, in this order:

1. **Switch** (`switching` flag): `switchCommand`, see below.
2. **Item** (`items` flag): `trainerItemCommand`, see below.
3. **Move:** `random` picks a random usable move and foe. The other picks score every usable move
   (`selectableMoves`: PP, Disable, Taunt, Torment, Encore, Choice lock …) and pick by the preset, then pick a target.
   With no usable move the command is Struggle (`moveIndex: -1`).
4. **Terastallization:** the move command gets `terastallize: true` when the battler can (`teraOption`) and it is the
   last of its trainer's party, or the last one still standing.

A boss's extra actions (`actionsPerTurn` > 1) call it with `fightOnly`, which skips steps 1, 2 and 4.

## Move scoring

Our own scale, after PokeRogue's idea of a user benefit plus a target benefit. Scoring takes no rng.

- **Damage:** computeDamage with no crit and the top roll, scaled to the average roll (×0.925); multi-hit moves by
  their average hits; fixed-damage and OHKO moves by their rule. The value is `100 × min(damage / HP, 1) ×
  accuracy`, ×1.5 for a likely KO. Explosion (×0.4), charge moves (×0.6) and recharge moves (×0.75) are worth less
  unless they KO. A move whose power is worked out in battle counts as 60 power.
- **Status moves:** each attr's worth: a major status (sleep / freeze 60, toxic 50, paralysis 45, burn 40,
  poison 30; with the `legendsStatus` feature sleep 45 and freeze 35), confusion (30), stat stages (by stat, worth less the further the stage has gone and, for the user's own
  rises, the lower its HP), healing by missing HP, Rest, Protect, Substitute, tags, side conditions, weather. A
  little-known status move is worth 10. A damaging move's secondary effects count for half that worth × their chance.
- **Targets:** each choosable target is scored; a spread move is the sum over everything it hits, with allies
  hit counting against it. The move's score is its best target's.
- **Picking the target** (PokeRogue): shift the scores so the lowest is at least 1, drop those under half the
  best, then pick by weight (label `aiTarget`).

## Switching

PokeRogue's matchup switch (`switching.js`):

- **Matchup score** (about 0–16): `(atkScore + defScore) × hpDiffRatio` against each foe on the field.
  defScore is 1 / the effectiveness of each foe type on the Pokémon; atkScore is the average effectiveness of its
  damaging moves with PP, STAB ×1.5; hpDiffRatio is its HP share plus the foe's missing share, ×1.25 when it is
  faster. A dying active Pokémon (≤ 1/5 HP) that is faster or still hits hard counts as a sacrifice. Spikes cut a
  grounded Pokémon's score by the HP they would take. There is no legendary halving.
- **Switching out:** when the best benched score × the dampener is at least 3× (2× with `boss`) the active
  Pokémon's. The dampener (PokeRogue `enemySwitchCounter`) is `1 − 0.1^(1/n)` after n switches in a row, and each
  turn without a switch takes one off n. Never when wild, trapped or (Gen 1) binding. In doubles, two Pokémon never pick the
  same bench member.
- **Replacements:** after a faint or Baton Pass, the best matchup comes in; without the flag, the first benched
  Pokémon. Ties use label `aiSwitch`.

## Trainer items

pokeemerald's ShouldUseItem (battle_ai_switch_items.c), in every generation. pokered and pokecrystal decide
trainer items by trainer class instead, which is not reproduced.

- `enemy.items` lists up to 4 items (trainer battles only). Each one must be something a trainer can use in the
  generation: HP items, Full Restore, status cures, X items, Dire Hit, Guard Spec. Balls, PP items, revives and
  escape items are config errors.
- Each item is used once, by whichever Pokémon needs it, and is taken off the list when chosen, so two Pokémon in
  a double never pick the same one. The player's bag is never touched.
- **Which items are looked at:** the first one always; item *i* (0-based) only while the trainer has at most
  `itemsNo − i + 1` Pokémon left, so later items are kept for the end of the battle.
- **When:** Full Restore below 1/4 HP. HP items below 1/4 HP, or with more HP missing than they heal (Max Potion
  counts as 255). Cures when the Pokémon has a status or confusion the item cures. X items and Dire Hit on its first
  turn out only. Guard Spec on its first turn out with no Mist up.
- **In the turn:** the command is `{ type: 'item', slot, item, target: partyIndex, trainerItem: true }`. It goes
  first, with the player's items (ItemPhase), and emits `item:use` with `side: 1`.
- **Text:** Gen 3 prints "ROXANNE used HYPER POTION!" then the result: "Foe ONIX's HYPER POTION restored health!",
  "… cured paralysis!", "Using X DEFEND, the DEFENSE of Foe ONIX rose!", "Foe ONIX used DIRE HIT to get pumped!",
  or Mist's text. A cure for confusion and another status prints the sleep line, as pokeemerald does. Gen 1/2
  print "ROXANNE used SUPER POTION on ONIX!", and only a stat item says more.

- **Checking a list up front:** the engine exports `aiItemType(effect)` (null when a trainer can't use the item),
  `normalizeTrainerItems(items, generation)` (what `normalizeConfig` runs; throws on a bad list) and
  `MAX_TRAINER_ITEMS` (4). A game uses them to drop bad entries from map data instead of failing the battle;
  character's `toBattleConfig.js trainerItems` does this.

## Player-side AI trainers

A `player.trainers` trainer with no `ai` plays `smart` without switching or items (`aiFlags: ['-switching',
'-items']`), whether it is AI-controlled from the start or handed over with `battle.setController`. Give `ai` /
`aiFlags` to change that. AI slots aren't in the requests; their commands are picked when the response comes in.
Bag items on the player's side are not used by the AI.

## Wild Pokémon

A wild side never switches or uses items, whatever its flags. Wild and boss battles default to `random`; give
`enemy.ai` (e.g. `smart`) for a smarter wild Pokémon or raid boss. A wild Pokémon beside a trainer (`enemy.wildPartner`)
plays the `wild` preset whatever the trainer's is, and never switches or uses items.

## Testing

- `ai/ai.test.js`: presets, flags, scoring, picking, targets.
- `ai/switching.test.js`: matchup scores, switching, the dampener, `boss`, replacements.
- `ai/trainerItems.test.js`: item rules, text, the keep rule, doubles, Gen 1/2.
- `testing/golden/trainerItems.test.js`: a Gen 3 gym leader with four items.
- `testing/fuzz.test.js` "smart vs smart": every format × battle type × Gen 1–3 with both sides played by
  `smart` and the enemy trainer carrying random items.
- The harness's AI, AI flags and Items fields, and its `trainer-ai-gen3` preset ([TestHarness.md](TestHarness.md)).

## Gen 4+ moves

`ai/modernMoves.js` values the Gen 4+ moves whose effect `moveScoring.js` can't read off their attrs, by `effect`: hazards
by how many foes are left to come in, Trick Room and Tailwind by who is faster, heals by the HP missing. A move that would
fail (Stealth Rock already up, Burn Up without a Fire type) scores as failing. Moves that need planning with an ally
(Instruct, After You, Electrify) are never worth choosing.
