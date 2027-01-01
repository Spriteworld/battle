// ─── Harness presets ────────────────────────────────────────────────────────
// Ready-made setups for the battle test harness. Parties are Showdown team text
// (showdownTeam.js) so they show up editable in the setup form.

/**
 * @typedef {object} HarnessPreset
 * @property {string} id
 * @property {string} name
 * @property {string} category - a CATEGORIES id (groups the preset menu)
 * @property {string} [description]
 * @property {number} generation
 * @property {'single'|'double'|'triple'|'horde'|'boss'|'raid'|'sextuple'} format - data FORMAT_LAYOUT id
 * @property {'wild'|'trainer'} type
 * @property {number} seed
 * @property {string} player - Showdown team text
 * @property {string} enemy  - Showdown team text
 * @property {string} [enemyName]
 * @property {string} [enemySprite] - the trainer's battle sprite: a name from characters/trainer ('youngster')
 * @property {string} [enemyAi] - the enemy's AI preset (engine ai/presets.js; default the engine's)
 * @property {string} [enemyAiFlags] - AI flags to add or, with '-', remove ('switching, -items')
 * @property {string} [enemyItems] - the enemy trainer's items ('hyper_potion, x_attack')
 * @property {string} [weather] - WEATHER key that lasts the whole battle (RAIN, SUN, SANDSTORM, HAIL; FOG, the primal weathers and SNOW in later gens)
 * @property {string} [bag] - `item: count` list for the player's bag (default: HarnessApp DEFAULT_BAG)
 * @property {string} [dexCaught] - species caught: turns on critical captures (the `criticalCapture` battle feature)
 * @property {string} [catchingCharm] - '1': the player has the Catching Charm
 * @property {string} [hordeCatch] - 'any': a ball can be aimed at any of a horde (ruleset `horde.catchWhenOneLeft: false`)
 * @property {string} [trainers] - controllers for `player.trainers` ('human, ai, ai, ai'); the team is dealt out in turn
 * @property {string} [safari] - SAFARI BALLs left: makes it a Safari Zone battle (config `safari`; wild singles)
 * @property {string} [ghost] - 'veiled' or 'unveiled': a Pokémon Tower ghost, without or with the SILPH SCOPE (config `ghost`; wild singles)
 * @property {string} [catchExp] - '1': a catch gives EXP (the `catchExp` battle feature, Gen 6+ games)
 * @property {string} [passives] - '1': PokeRogue passives for everyone (`options.extras.passives`); `Passive:` team lines set one
 * @property {string} [abilityGen] - '3'–'5': the `abilityGen` battle feature (which generation's ability versions apply)
 * @property {string} [tera] - '1' / '0': the `terastallization` battle feature on / off (default: Gen 9+); `Tera Type:` team lines set the type
 */

/** Preset menu groups, in menu order. */
export const CATEGORIES = [
  { id: 'basics', name: 'Basics' },
  { id: 'formats', name: 'Battle formats' },
  { id: 'weather', name: 'Weather' },
  { id: 'status', name: 'Status' },
  { id: 'volatile', name: 'Volatile effects' },
  { id: 'field', name: 'Field' },
  { id: 'generations', name: 'Generations' },
  { id: 'catching', name: 'Catching' },
  { id: 'extras', name: 'PokeRogue extras' },
];

/** @type {HarnessPreset[]} */
export const PRESETS = [
  {
    id: 'wild-gen3', category: 'basics', name: 'Gen 3 wild single', generation: 3, format: 'single', type: 'wild', seed: 2024,
    player: `Treecko
Ability: Overgrow
Level: 7
Adamant Nature
- Pound
- Leer
- Absorb`,
    enemy: `Poochyena
Ability: Run Away
Level: 6
- Tackle
- Howl`,
  },
  {
    id: 'trainer-gen3', category: 'basics', name: 'Gen 3 trainer single', generation: 3, format: 'single', type: 'trainer', seed: 1,
    player: `Bulbasaur
Ability: Overgrow
Level: 20
- Tackle
- Leech Seed
- Vine Whip
- Growl

Charmander
Ability: Blaze
Level: 20
- Scratch
- Ember
- Smokescreen

Squirtle
Ability: Torrent
Level: 20
- Tackle
- Bubble
- Withdraw`,
    enemy: `Pidgey
Ability: Keen Eye
Level: 18
- Gust
- Sand Attack
- Quick Attack

Rattata
Ability: Guts
Level: 18
- Tackle
- Hyper Fang
- Tail Whip`,
    enemyName: 'YOUNGSTER',
    enemySprite: 'youngster',
  },
  {
    id: 'trainer-ai-gen3', category: 'basics', name: 'Gen 3 gym leader AI with items', generation: 3, format: 'single', type: 'trainer', seed: 4,
    description: 'The gym_leader AI preset: scored moves, switching to a counter, and items (X Defend on its first turn, potions low on HP; later items are kept for the last Pokémon).',
    player: `Blaziken
Ability: Blaze
Level: 40
- Blaze Kick
- Sky Uppercut
- Slash`,
    enemy: `Graveler
Ability: Sturdy
Level: 30
- Rock Throw
- Magnitude

Nosepass
Ability: Sturdy
Level: 30
- Rock Throw
- Thunder Wave

Onix
Ability: Sturdy
Level: 32
- Rock Tomb
- Bind`,
    enemyName: 'ROXANNE',
    enemyAi: 'gym_leader',
    enemyItems: 'x_defend, super_potion, full_heal, hyper_potion',
  },
  {
    id: 'double-gen3', category: 'basics', name: 'Gen 3 trainer double', generation: 3, format: 'double', type: 'trainer', seed: 5,
    player: `Blaziken
Ability: Blaze
Level: 40
- Blaze Kick
- Sky Uppercut
- Protect

Gardevoir
Ability: Synchronize
Level: 40
- Psychic
- Calm Mind
- Reflect

Swampert
Ability: Torrent
Level: 40
- Surf
- Earthquake`,
    enemy: `Mightyena
Ability: Intimidate
Level: 38
- Bite
- Roar
- Take Down

Linoone
Ability: Pickup
Level: 38
- Headbutt
- Belly Drum

Whiscash
Ability: Oblivious
Level: 38
- Earthquake
- Water Gun`,
    enemyName: 'GRUNT',
  },
  // ─── Battle formats ─────────────────────────────────────────────────────
  {
    id: 'shiny-gen3', category: 'basics', name: 'Gen 3 shiny Pokémon', generation: 3, format: 'single', type: 'wild', seed: 7,
    description: 'Shiny: Yes on both sides. The shiny lead and the shiny wild Gyarados come out with shiny sprites and the '
      + 'sparkle; the party screen shows the shiny icon for the lead and for the shiny Mudkip on the bench, and the plain '
      + 'one for Torchic. A caught shiny stays shiny.',
    player: `Treecko
Shiny: Yes
Ability: Overgrow
Level: 20
- Pound
- Leer
- Absorb

Torchic
Ability: Blaze
Level: 20
- Scratch
- Ember

Mudkip
Shiny: Yes
Ability: Torrent
Level: 20
- Tackle
- Water Gun`,
    enemy: `Gyarados
Shiny: Yes
Ability: Intimidate
Level: 15
- Splash
- Bite`,
    bag: 'poke_ball: 5, master_ball: 1',
  },
  // Field layouts. Triples have adjacency and Shift; raids can have one trainer per slot (`trainers`).
  // Boss and raid bosses have HP segments (`Boss: N`): the harness draws one health bar per segment.
  {
    id: 'triple-gen3', category: 'formats', name: 'Gen 3 trainer triple (3v3)', generation: 3, format: 'triple', type: 'trainer', seed: 61,
    description: 'Three slots a side: battlers 0, 2, 4 against 1, 3, 5. Every battler can reach every other.',
    player: `Sceptile
Ability: Overgrow
Level: 45
- Leaf Blade
- Quick Attack

Blaziken
Ability: Blaze
Level: 45
- Blaze Kick
- Sky Uppercut

Swampert
Ability: Torrent
Level: 45
- Surf
- Earthquake

Manectric
Ability: Static
Level: 45
- Thunderbolt
- Quick Attack`,
    enemy: `Mightyena
Ability: Intimidate
Level: 43
- Bite
- Take Down

Crobat
Ability: Inner Focus
Level: 43
- Wing Attack
- Confuse Ray

Camerupt
Ability: Magma Armor
Level: 43
- Ember
- Earthquake

Walrein
Ability: Thick Fat
Level: 43
- Surf
- Ice Beam`,
    enemyName: 'ADMIN',
  },
  {
    id: 'horde-gen3', category: 'formats', name: 'Gen 3 wild horde (1v5)', generation: 3, format: 'horde', type: 'wild', seed: 62,
    description: 'One Pokémon against five wild ones at battlers 1, 3, 5, 7, 9. Surf hits all five at half damage; Thunderbolt picks one.',
    player: `Swampert
Ability: Torrent
Level: 40
- Surf
- Thunderbolt
- Earthquake
- Protect

Gardevoir
Ability: Synchronize
Level: 40
- Psychic
- Calm Mind`,
    enemy: `Zigzagoon
Ability: Pickup
Level: 20
- Tackle
- Growl

Zigzagoon
Ability: Pickup
Level: 20
- Tackle
- Tail Whip

Wurmple
Ability: Shield Dust
Level: 20
- Tackle
- String Shot

Poochyena
Ability: Run Away
Level: 20
- Tackle
- Howl

Taillow
Ability: Guts
Level: 20
- Peck
- Growl`,
  },
  {
    id: 'horde-catch-any-gen3', category: 'formats', name: 'Gen 3 horde: catch any of them', generation: 3, format: 'horde', type: 'wild', seed: 66,
    hordeCatch: 'any',
    description: 'A horde under a ruleset with horde.catchWhenOneLeft false: BAG → a ball asks which of the five to throw at. A caught Pokémon leaves the field and the battle goes on; the result lists every catch.',
    bag: 'poke_ball: 10, great_ball: 10, ultra_ball: 10, master_ball: 5',
    player: `Swampert
Ability: Torrent
Level: 40
- Surf
- Thunderbolt
- Protect`,
    enemy: `Zigzagoon
Ability: Pickup
Level: 8
- Tackle

Poochyena
Ability: Run Away
Level: 8
- Tackle

Wurmple
Ability: Shield Dust
Level: 8
- String Shot

Lotad
Ability: Swift Swim
Level: 8
- Growl

Seedot
Ability: Chlorophyll
Level: 8
- Harden`,
  },
  {
    id: 'boss-gen3', category: 'formats', name: 'Gen 3 wild boss (2v1)', generation: 3, format: 'boss', type: 'wild', seed: 63,
    description: 'Two Pokémon (battlers 0, 2) against one boss (1) with 3 health bars (Boss: 3). Each broken bar raises one of its stats; only a Master Ball catches it before its last bar.',
    // Tuned so each shield (a third of Aggron's 248 HP) takes two hits (Meteor Mash 43–51, Water Gun 61–72), and
    // Aggron's Iron Tail and Take Down can't knock either out in one hit, even at +2 Attack or with a critical hit.
    player: `Metagross
Ability: Clear Body
Level: 65
- Meteor Mash
- Psychic
- Protect

Swampert
Ability: Torrent
Level: 65
- Water Gun
- Protect`,
    enemy: `Aggron
Ability: Sturdy
Level: 88
Boss: 3
- Iron Tail
- Take Down
- Protect`,
  },
  {
    id: 'boss-trainer-gen3', category: 'formats', name: 'Gen 3 trainer boss (2v1)', generation: 3, format: 'boss', type: 'trainer', seed: 64,
    description: "Two Pokémon against a trainer whose Pokémon come out one at a time. The ace has 2 health bars and, being a trainer's, gets no boosts.",
    player: `Swampert
Ability: Torrent
Level: 50
- Surf
- Earthquake

Manectric
Ability: Static
Level: 50
- Thunderbolt
- Quick Attack`,
    enemy: `Skarmory
Ability: Keen Eye
Level: 52
- Steel Wing
- Spikes

Salamence
Ability: Intimidate
Level: 55
Boss: 2
- Dragon Claw
- Flamethrower`,
    enemyName: 'CHAMPION',
    enemySprite: 'steven',
  },
  {
    id: 'raid-gen3', category: 'formats', name: 'Gen 3 wild raid (4v1)', generation: 3, format: 'raid', type: 'wild', seed: 65,
    trainers: 'human, ai, ai, ai',
    description: 'Four trainers (battlers 0, 2, 4, 6) with two Pokémon each against one boss (1) with 5 health bars and two actions a turn: you play P1, the AI the rest. "Trainers" panel: hand a trainer to the AI or take one over. Win, and each trainer with a ball gets a throw. There is no running from a raid.',
    player: `Blaziken
Ability: Blaze
Level: 50
- Sky Uppercut
- Blaze Kick

Gardevoir
Ability: Synchronize
Level: 50
- Psychic
- Reflect

Swampert
Ability: Torrent
Level: 50
- Surf
- Earthquake

Manectric
Ability: Static
Level: 50
- Thunderbolt
- Spark

Skarmory
Ability: Keen Eye
Level: 50
- Steel Wing
- Fly

Salamence
Ability: Intimidate
Level: 50
- Dragon Claw
- Fly

Starmie
Ability: Natural Cure
Level: 50
- Surf
- Psychic

Breloom
Ability: Effect Spore
Level: 50
- Mach Punch
- Sky Uppercut`,
    enemy: `Metagross
Ability: Clear Body
Level: 50
Boss: 5 (2 actions)
- Meteor Mash
- Psychic
- Earthquake`,
  },
  {
    id: 'sextuple-gen3', category: 'formats', name: 'Gen 3 trainer 6v6 (six on the field)', generation: 3, format: 'sextuple', type: 'trainer', seed: 66,
    description: 'Our own format: both full teams on the field at once, battlers 0, 2 … 10 against 1, 3 … 11. Every battler can reach every other; Surf hits all six foes, Earthquake every other battler.',
    player: `Sceptile
Ability: Overgrow
Level: 50
- Leaf Blade
- Quick Attack

Blaziken
Ability: Blaze
Level: 50
- Blaze Kick
- Sky Uppercut

Swampert
Ability: Torrent
Level: 50
- Surf
- Earthquake

Gardevoir
Ability: Synchronize
Level: 50
- Psychic
- Reflect

Manectric
Ability: Static
Level: 50
- Thunderbolt
- Quick Attack

Aggron
Ability: Sturdy
Level: 50
- Iron Tail
- Protect`,
    enemy: `Mightyena
Ability: Intimidate
Level: 50
- Bite
- Take Down

Crobat
Ability: Inner Focus
Level: 50
- Wing Attack
- Confuse Ray

Camerupt
Ability: Magma Armor
Level: 50
- Ember
- Earthquake

Walrein
Ability: Thick Fat
Level: 50
- Surf
- Ice Beam

Claydol
Ability: Levitate
Level: 50
- Psychic
- Light Screen

Salamence
Ability: Intimidate
Level: 50
- Dragon Claw
- Flamethrower`,
    enemyName: 'ELITE',
  },
  {
    id: 'spikes-gen3', category: 'field', name: 'Gen 3 Spikes + Rapid Spin', generation: 3, format: 'single', type: 'trainer', seed: 3,
    player: `Staryu
Ability: Natural Cure
Level: 35
- Rapid Spin
- Water Gun

Bulbasaur
Ability: Overgrow
Level: 35
HP: 1
- Vine Whip

Charmander
Ability: Blaze
Level: 35
- Ember`,
    enemy: `Cloyster
Ability: Shell Armor
Level: 40
- Spikes
- Tackle
- Aurora Beam`,
    enemyName: 'SWIMMER',
  },
  {
    id: 'wild-gen1', category: 'generations', name: 'Gen 1 wild single', generation: 1, format: 'single', type: 'wild', seed: 7,
    player: `Pikachu
Level: 9
IVs: 19 Atk / 17 Def / 21 SpA / 25 Spe
- Thunder Shock
- Growl`,
    enemy: `Rattata
Level: 8
- Tackle
- Tail Whip`,
  },
  {
    id: 'trainer-gen2', category: 'generations', name: 'Gen 2 trainer single', generation: 2, format: 'single', type: 'trainer', seed: 11,
    player: `Cyndaquil (M)
Level: 14
- Ember
- Tackle
- Smokescreen

Sentret
Level: 12
- Scratch
- Defense Curl`,
    enemy: `Bellsprout
Level: 12
- Vine Whip
- Growth

Hoothoot
Level: 13
- Peck
- Hypnosis`,
    enemyName: 'SAGE',
  },
  {
    id: 'abilities-gen45', category: 'generations', name: 'Gen 4 / 5 abilities', generation: 3, format: 'single', type: 'trainer', seed: 12,
    abilityGen: '5',
    description: 'Gen 3 Pokémon with abilities they get in Gen 4 and 5, under Gen 5 ability rules (Ability gen 5). Sableye\'s Prankster puts Confuse Ray first; Mightyena\'s Moxie raises its Attack for each knockout; Breloom\'s Poison Heal heals it while poisoned. On the other side, Golem\'s Sturdy keeps it at 1 HP after a knockout hit from full HP (Gen 5), and Absol\'s Justified raises its Attack when a Dark move hits it. Set Ability gen to 3 for the Gen 3 Sturdy.',
    player: `Mightyena
Ability: Moxie
Level: 40
- Crunch
- Take Down

Sableye
Ability: Prankster
Level: 40
- Confuse Ray
- Night Shade

Breloom
Ability: Poison Heal
Level: 40
- Mach Punch
- Spore`,
    enemy: `Golem
Ability: Sturdy
Level: 36
- Rock Throw
- Toxic

Absol
Ability: Justified
Level: 36
- Slash
- Bite`,
    enemyName: 'BLACK BELT',
  },
  {
    id: 'tera-gen9', category: 'generations', name: 'Gen 9 Terastallization', generation: 9, format: 'single', type: 'trainer', seed: 13,
    description: 'Gen 9 Tera rules (the terastallization battle feature). Once a battle, turn on Terastallize on the FIGHT screen: '
      + 'Charizard (Tera Fire) gets ×2 STAB on Flamethrower and loses its Flying weakness to Rock; Gengar (Tera Stellar) keeps its types and '
      + 'boosts the first move of each type. The trainer Terastallizes its ace, Gyarados, into Ground (Electric no longer hurts it). '
      + 'Tera Blast takes the Tera type.',
    player: `Charizard
Ability: Blaze
Level: 50
Tera Type: Fire
- Flamethrower
- Air Slash
- Dragon Pulse
- Tera Blast

Gengar
Ability: Cursed Body
Level: 50
Tera Type: Stellar
- Shadow Ball
- Sludge Bomb
- Thunderbolt
- Tera Blast`,
    enemy: `Pidgeot
Ability: Keen Eye
Level: 48
- Air Slash
- Quick Attack

Gyarados
Ability: Intimidate
Level: 50
Tera Type: Ground
- Waterfall
- Earthquake
- Ice Fang`,
    enemyName: 'ACE TRAINER',
  },
  // ── Weather (permanent: set in the config, no countdown) ──────────────────
  {
    id: 'weather-rain', category: 'weather', name: 'Rain', generation: 3, format: 'single', type: 'trainer', seed: 21,
    weather: 'RAIN',
    description: 'Water ×1.5, Fire ×0.5, Thunder never misses, Solar Beam power halved.',
    player: `Lapras
Ability: Water Absorb
Level: 50
- Surf
- Thunder
- Solar Beam
- Weather Ball`,
    enemy: `Arcanine
Ability: Intimidate
Level: 50
- Flamethrower
- Bite

Lanturn
Ability: Volt Absorb
Level: 50
- Surf
- Thunder`,
    enemyName: 'SWIMMER',
  },
  {
    id: 'weather-sun', category: 'weather', name: 'Harsh sun', generation: 3, format: 'single', type: 'trainer', seed: 22,
    weather: 'SUN',
    description: 'Fire ×1.5, Water ×0.5, Solar Beam skips its charge turn, Thunder 50% accuracy, no freezing.',
    player: `Ninetales
Ability: Flash Fire
Level: 60
- Flamethrower
- Solar Beam
- Weather Ball
- Will-O-Wisp`,
    enemy: `Vaporeon
Ability: Water Absorb
Level: 50
- Surf
- Ice Beam

Venusaur
Ability: Overgrow
Level: 50
- Solar Beam
- Sleep Powder`,
    enemyName: 'KINDLER',
  },
  {
    id: 'weather-sandstorm', category: 'weather', name: 'Sandstorm', generation: 3, format: 'single', type: 'trainer', seed: 23,
    weather: 'SANDSTORM',
    description: 'Non-Rock/Ground/Steel battlers lose 1/16 HP each turn; Dig dodges it.',
    player: `Pidgeot
Ability: Keen Eye
Level: 45
- Wing Attack
- Quick Attack

Golem
Ability: Sturdy
Level: 45
- Rock Slide
- Earthquake
- Dig`,
    enemy: `Skarmory
Ability: Keen Eye
Level: 45
- Steel Wing
- Fury Attack

Sandslash
Ability: Sand Veil
Level: 45
- Slash
- Dig`,
    enemyName: 'RUIN MANIAC',
  },
  {
    id: 'weather-hail', category: 'weather', name: 'Hail', generation: 3, format: 'single', type: 'trainer', seed: 24,
    weather: 'HAIL',
    description: 'Non-Ice battlers lose 1/16 HP each turn; Weather Ball turns Ice, power 100.',
    player: `Walrein
Ability: Thick Fat
Level: 50
- Blizzard
- Weather Ball
- Body Slam`,
    enemy: `Dragonite
Ability: Inner Focus
Level: 50
- Dragon Claw
- Wing Attack

Glalie
Ability: Inner Focus
Level: 50
- Ice Beam
- Crunch`,
    enemyName: 'SKIER',
  },
  {
    id: 'weather-clash', category: 'weather', name: 'Rain Dance vs Sunny Day', generation: 3, format: 'single', type: 'trainer', seed: 25,
    description: 'Both sides set weather by move (5 turns each); the later one replaces the earlier.',
    player: `Starmie
Ability: Natural Cure
Level: 55
- Surf
- Rain Dance
- Thunder`,
    enemy: `Houndoom
Ability: Flash Fire
Level: 45
- Flamethrower
- Sunny Day
- Crunch`,
    enemyName: 'BLAINE',
  },
  {
    id: 'weather-heavy-rain', category: 'weather', name: 'Primordial Sea vs Drought', generation: 6, format: 'single', type: 'trainer', seed: 26,
    description: 'Heavy rain (Gen 6): Fire moves fizzle out, Drought and Sunny Day are blocked; it lifts when Kyogre leaves.',
    player: `Kyogre
Ability: Primordial Sea
Level: 60
- Surf
- Thunder
- Sunny Day

Pikachu
Ability: Static
Level: 50
- Thunderbolt`,
    enemy: `Groudon
Ability: Drought
Level: 60
- Flamethrower
- Earthquake`,
    enemyName: 'MAGMA ADMIN',
  },
  {
    id: 'weather-strong-winds', category: 'weather', name: 'Strong winds', generation: 6, format: 'single', type: 'trainer', seed: 27,
    description: 'Delta Stream (Gen 6): moves super effective on Flying hit it neutrally, with "The mysterious strong winds weakened the attack!".',
    player: `Jolteon
Ability: Volt Absorb
Level: 50
- Thunderbolt
- Ice Beam`,
    enemy: `Rayquaza
Ability: Delta Stream
Level: 50
- Dragon Claw
- Fly`,
    enemyName: 'DRAGON TAMER',
  },
  {
    id: 'weather-wind', category: 'weather', name: 'Wind', generation: 3, format: 'single', type: 'trainer', seed: 29,
    weather: 'WIND',
    description: 'Wind (the map\'s): Snorlax, on the ground, does 35% less damage; Pidgeot does as much as ever.',
    player: `Pidgeot
Ability: Keen Eye
Level: 50
- Wing Attack
- Quick Attack`,
    enemy: `Snorlax
Ability: Immunity
Level: 50
- Body Slam`,
    enemyName: 'HIKER',
  },
  {
    id: 'weather-ash', category: 'weather', name: 'Volcanic ash', generation: 3, format: 'single', type: 'trainer', seed: 30,
    weather: 'ASH',
    description: 'Volcanic ash (the map\'s): 1/16 of max HP a turn and a 10% chance of a burn, except for Fire types; Fire moves do 10% more.',
    player: `Magmar
Ability: Flame Body
Level: 50
- Flamethrower
- Smokescreen`,
    enemy: `Snorlax
Ability: Immunity
Level: 50
- Body Slam`,
    enemyName: 'HIKER',
  },
  {
    id: 'weather-fog', category: 'weather', name: 'Fog', generation: 4, format: 'single', type: 'trainer', seed: 28,
    weather: 'FOG',
    description: 'Fog: every move\'s accuracy ×7/10; Weather Ball stays Normal-type at power 100; no damage.',
    player: `Alakazam
Ability: Synchronize
Level: 50
- Psychic
- Weather Ball
- Swift`,
    enemy: `Gengar
Ability: Levitate
Level: 50
- Shadow Ball
- Hypnosis`,
    enemyName: 'CHANNELER',
  },
  {
    id: 'weather-snow', category: 'weather', name: 'Snow', generation: 9, format: 'single', type: 'trainer', seed: 29,
    weather: 'SNOW',
    description: 'Snow (Gen 9): no damage; Ice types\' DEFENSE ×1.5; Blizzard never misses; Snowscape sets snow.',
    player: `Glaceon
Ability: Ice Body
Level: 50
- Blizzard
- Body Slam
- Snowscape`,
    enemy: `Machamp
Ability: Guts
Level: 50
- Cross Chop
- Rock Slide`,
    enemyName: 'SKIER',
  },

  // ── Status ────────────────────────────────────────────────────────────────
  {
    id: 'status-burn-toxic', category: 'status', name: 'Burn and Toxic', generation: 3, format: 'single', type: 'trainer', seed: 31,
    description: 'Burn halves physical damage and chips 1/8; Toxic chips 1/16, 2/16, 3/16 … and resets on switching out.',
    player: `Gengar
Ability: Levitate
Level: 50
- Shadow Ball
- Will-O-Wisp
- Toxic
- Protect`,
    enemy: `Snorlax
Ability: Thick Fat
Level: 50
- Body Slam
- Rest

Machamp
Ability: Guts
Level: 50
- Cross Chop
- Rock Slide`,
    enemyName: 'SCIENTIST',
  },
  {
    id: 'status-paralysis', category: 'status', name: 'Paralysis', generation: 3, format: 'single', type: 'trainer', seed: 32,
    description: 'Thunder Wave and Body Slam: speed quartered, 25% full paralysis. Ground types are immune to Thunder Wave.',
    player: `Raichu
Ability: Static
Level: 50
- Thunderbolt
- Thunder Wave
- Body Slam`,
    enemy: `Jolteon
Ability: Volt Absorb
Level: 50
- Thunder Wave
- Thunderbolt

Dugtrio
Ability: Arena Trap
Level: 50
- Earthquake
- Slash`,
    enemyName: 'GUITARIST',
  },
  {
    id: 'status-sleep', category: 'status', name: 'Sleep', generation: 3, format: 'single', type: 'trainer', seed: 33,
    description: 'Spore and Hypnosis; Snore works only while asleep; Rest heals fully and sleeps 2 turns.',
    player: `Breloom
Ability: Effect Spore
Level: 50
- Mach Punch
- Spore
- Snore
- Rest`,
    enemy: `Gengar
Ability: Levitate
Level: 50
- Hypnosis
- Shadow Ball

Snorlax
Ability: Immunity
Level: 50
- Body Slam
- Rest`,
    enemyName: 'HEX MANIAC',
  },
  {
    id: 'status-gen2', category: 'status', name: 'Gen 2 status', generation: 2, format: 'single', type: 'trainer', seed: 34,
    description: 'Gen 2 rules: frozen Pokémon thaw at the end of a turn (10%), Toxic becomes poison after switching.',
    player: `Jynx
Level: 40
- Ice Beam
- Lovely Kiss
- Toxic`,
    enemy: `Electabuzz
Level: 40
- Thunder Punch
- Thunder Wave

Magmar
Level: 40
- Fire Punch
- Confuse Ray`,
    enemyName: 'BURGLAR',
  },

  // ── Volatile effects ──────────────────────────────────────────────────────
  {
    id: 'volatile-confusion', category: 'volatile', name: 'Confusion', generation: 3, format: 'single', type: 'trainer', seed: 41,
    description: 'Confuse Ray, Supersonic and Swagger: 2–5 turns, 50% to hit itself with a typeless 40-power attack.',
    player: `Crobat
Ability: Inner Focus
Level: 55
- Wing Attack
- Confuse Ray
- Supersonic
- Swagger`,
    enemy: `Hypno
Ability: Insomnia
Level: 45
- Psychic
- Confusion

Kangaskhan
Ability: Early Bird
Level: 45
- Mega Punch
- Dizzy Punch`,
    enemyName: 'PSYCHIC',
  },
  {
    id: 'volatile-seed-bind', category: 'volatile', name: 'Leech Seed, Wrap and Rapid Spin', generation: 3, format: 'single', type: 'trainer', seed: 42,
    description: 'Leech Seed drains 1/8 to the opponent; Wrap traps and chips 1/16 for 2–5 turns; Rapid Spin frees the user.',
    player: `Forretress
Ability: Sturdy
Level: 45
- Rapid Spin
- Spikes
- Explosion

Venusaur
Ability: Overgrow
Level: 45
- Razor Leaf
- Leech Seed
- Sleep Powder`,
    enemy: `Arbok
Ability: Intimidate
Level: 45
- Wrap
- Bite
- Leech Seed

Dewgong
Ability: Thick Fat
Level: 45
- Aurora Beam
- Leech Seed`,
    enemyName: 'BUG CATCHER',
  },
  {
    id: 'volatile-nightmare', category: 'volatile', name: 'Nightmare and Dream Eater', generation: 3, format: 'single', type: 'trainer', seed: 43,
    description: 'Hypnosis, then Nightmare (1/4 HP per sleeping turn) and Dream Eater (only works on a sleeping target).',
    player: `Gengar
Ability: Levitate
Level: 50
- Shadow Ball
- Hypnosis
- Nightmare
- Dream Eater`,
    enemy: `Slowbro
Ability: Oblivious
Level: 50
- Surf
- Yawn

Snorlax
Ability: Immunity
Level: 50
- Body Slam
- Rest
- Snore`,
    enemyName: 'HEX MANIAC',
  },
  {
    id: 'volatile-stockpile', category: 'volatile', name: 'Stockpile, Spit Up and Swallow', generation: 3, format: 'single', type: 'trainer', seed: 44,
    description: 'Stockpile up to 3; Spit Up hits for 100/200/300, Swallow heals 1/4, 1/2, all. Both fail with none stored.',
    player: `Swalot
Ability: Liquid Ooze
Level: 45
- Sludge Bomb
- Stockpile
- Spit Up
- Swallow`,
    enemy: `Hariyama
Ability: Thick Fat
Level: 45
- Arm Thrust
- Belly Drum

Wailord
Ability: Water Veil
Level: 45
- Water Spout
- Rest`,
    enemyName: 'BLACK BELT',
  },
  {
    id: 'volatile-perish-song', category: 'volatile', name: 'Perish Song', generation: 3, format: 'single', type: 'trainer', seed: 45,
    description: 'Every battler on the field faints after 3 more turns unless it switches out; Mean Look stops the escape.',
    player: `Lapras
Ability: Water Absorb
Level: 50
- Ice Beam
- Perish Song
- Protect

Umbreon
Ability: Synchronize
Level: 50
- Faint Attack
- Mean Look`,
    enemy: `Misdreavus
Ability: Levitate
Level: 50
- Shadow Ball
- Perish Song
- Mean Look

Politoed
Ability: Water Absorb
Level: 50
- Surf
- Perish Song`,
    enemyName: 'SUPER NERD',
  },

  // ── Field ─────────────────────────────────────────────────────────────────
  {
    id: 'field-screens', category: 'field', name: 'Reflect, Light Screen, Safeguard', generation: 3, format: 'single', type: 'trainer', seed: 51,
    description: 'Screens halve damage for 5 turns (not crits); Brick Break shatters them; Safeguard blocks status.',
    player: `Starmie
Ability: Natural Cure
Level: 50
- Psychic
- Reflect
- Light Screen
- Safeguard`,
    enemy: `Machamp
Ability: Guts
Level: 50
- Brick Break
- Cross Chop

Alakazam
Ability: Synchronize
Level: 50
- Psychic
- Thunder Wave`,
    enemyName: 'BLACK BELT',
  },
  {
    id: 'field-mist-sport', category: 'field', name: 'Mist, Mud Sport, Water Sport', generation: 3, format: 'single', type: 'trainer', seed: 52,
    description: 'Mist blocks stat drops for 5 turns; Mud Sport / Water Sport halve Electric / Fire while the user is in.',
    player: `Whiscash
Ability: Oblivious
Level: 45
- Surf
- Mud Sport
- Water Sport
- Mist`,
    enemy: `Manectric
Ability: Static
Level: 45
- Thunderbolt
- Growl

Magcargo
Ability: Magma Armor
Level: 45
- Flamethrower
- Screech`,
    enemyName: 'CAMPER',
  },
  {
    id: 'double-gen3-weather', category: 'basics', name: 'Gen 3 double in rain', generation: 3, format: 'double', type: 'trainer', seed: 26,
    weather: 'RAIN',
    description: 'Doubles under permanent rain: spread Surf at 0.5× per target, boosted by rain; Thunder never misses.',
    player: `Ludicolo
Ability: Swift Swim
Level: 45
- Surf
- Giga Drain

Manectric
Ability: Static
Level: 45
- Thunder
- Quick Attack`,
    enemy: `Pelipper
Ability: Keen Eye
Level: 45
- Wing Attack
- Water Gun

Sharpedo
Ability: Rough Skin
Level: 45
- Crunch
- Surf`,
    enemyName: 'TEAM AQUA',
  },
  {
    id: 'catch-gen3', category: 'catching', name: 'Gen 3 wild catch (special balls)', generation: 3, format: 'single', type: 'wild', seed: 99,
    description: 'Lotad (catch rate 255) can break out at full HP; after False Swipe a Net Ball (Water ×3) is a sure catch. '
      + 'Also: Nest Ball (low level), Timer Ball (grows each turn), Dive Ball (×1 here: not underwater), Spore (sleep ×2).',
    player: `Breloom
Ability: Effect Spore
Level: 30
- False Swipe
- Spore
- Splash`,
    enemy: `Lotad
Ability: Swift Swim
Level: 8
- Astonish
- Growl`,
    bag: 'poke_ball: 10, great_ball: 5, ultra_ball: 5, net_ball: 5, nest_ball: 5, timer_ball: 5, dive_ball: 5, master_ball: 1',
  },
  {
    id: 'ghost-gen3', category: 'catching', name: 'Gen 3 ghost (no Silph Scope)', generation: 3, format: 'single', type: 'wild', seed: 114,
    ghost: 'veiled', bag: 'poke_ball: 5',
    description: 'A Pokémon Tower ghost nobody can identify: the player\'s Pokémon is too scared to move, balls are dodged '
      + 'and running always works.',
    player: `Pikachu
Ability: Static
Level: 25
- Thunderbolt`,
    enemy: `Gastly
Ability: Levitate
Level: 20
- Lick`,
  },
  {
    id: 'ghost-scope-gen3', category: 'catching', name: 'Gen 3 ghost (Silph Scope)', generation: 3, format: 'single', type: 'wild', seed: 115,
    ghost: 'unveiled', bag: 'poke_ball: 5',
    description: 'The Silph Scope shows the ghost is a Marowak as the battle opens. It fights as usual but still can\'t be caught.',
    player: `Pikachu
Ability: Static
Level: 35
- Surf`,
    enemy: `Marowak
Ability: Rock Head
Level: 30
- Bone Club`,
  },
  {
    id: 'safari-gen3', category: 'catching', name: 'Gen 3 Safari Zone', generation: 3, format: 'single', type: 'wild', seed: 113,
    safari: '30',
    description: 'BALL, BAIT, ROCK or RUN against a Chansey, with the player on the field in place of a Pokémon. A rock '
      + 'makes it easier to catch and likelier to flee, bait the reverse. It may flee after any turn.',
    player: `Bulbasaur
Ability: Overgrow
Level: 20
- Tackle`,
    enemy: `Chansey
Ability: Natural Cure
Level: 23
- Pound`,
  },
  {
    id: 'catch-critical', category: 'catching', name: 'Critical capture (PokeRogue extra, Gen 3)', generation: 3, format: 'single', type: 'wild', seed: 5,
    description: 'Dex caught 601 + Catching Charm: chance ⌊min(255, rate)·2.5·2/6⌋ / 256. Bagon (rate 45) asleep at 1 HP has rate 88: '
      + 'about 29% of throws are critical, shake once and need one check. Mainline has critical captures from Gen 5 only.',
    player: `Breloom
Ability: Effect Spore
Level: 30
- False Swipe
- Spore
- Splash`,
    enemy: `Bagon
Ability: Rock Head
Level: 10
- Rage
- Bite`,
    bag: 'poke_ball: 20, great_ball: 10',
    dexCaught: '601',
    catchingCharm: '1',
  },
  {
    id: 'catch-exp-gen3', category: 'catching', name: 'Gen 3 catch EXP (Gen 6+ rule)', generation: 3, format: 'single', type: 'wild', seed: 4,
    catchExp: '1',
    description: 'Catch EXP on (the catchExp battle feature, a Gen 6+ rule): after "Gotcha!" Caterpie gets the Rattata\'s EXP as if it had '
      + 'knocked it out (57 × 16 / 7 = 130), grows to level 7 and is listed to evolve into Metapod (outcome caught). Throw the Master Ball.',
    player: `Caterpie
Ability: Shield Dust
Level: 6
- Tackle
- String Shot`,
    enemy: `Rattata
Ability: Run Away
Level: 16
- Tackle
- Tail Whip`,
    bag: 'master_ball: 1, poke_ball: 5',
  },
  {
    id: 'catch-gen2', category: 'catching', name: 'Gen 2 wild catch (Apricorn balls)', generation: 2, format: 'single', type: 'wild', seed: 3,
    description: 'Level Ball (×4: your Pokémon is over twice the level), Heavy Ball (−20: Snorlax would get +40), '
      + 'Fast Ball (no boost: Ponyta is not on the list), Moon Ball and Love Ball (bugged, as in Crystal). Sleep adds 10; paralysis adds nothing (bug).',
    player: `Ponyta (F)
Level: 30
- Tackle
- Splash`,
    enemy: `Ponyta (M)
Level: 12
- Tackle
- Growl`,
    bag: 'poke_ball: 10, level_ball: 5, heavy_ball: 5, fast_ball: 5, moon_ball: 5, love_ball: 5, master_ball: 1',
  },
  {
    id: 'catch-gen1', category: 'catching', name: 'Gen 1 wild catch', generation: 1, format: 'single', type: 'wild', seed: 151,
    description: 'pokered ItemUseBall: Poké, Great, Ultra and Master Ball. Zero wobbles is "You missed the POKéMON!".',
    player: `Pikachu
Level: 20
- Thunder Wave
- Quick Attack`,
    enemy: `Pidgey
Level: 6
- Gust
- Sand Attack`,
    bag: 'poke_ball: 10, great_ball: 5, ultra_ball: 5, master_ball: 1',
  },
  {
    id: 'catch-trainer', category: 'catching', name: 'Gen 3 ball at a trainer', generation: 3, format: 'single', type: 'trainer', seed: 4,
    description: 'The trainer blocks the ball ("Don\'t be a thief!"); the ball is still used up.',
    player: `Mudkip
Ability: Torrent
Level: 10
- Tackle
- Water Gun`,
    enemy: `Zigzagoon
Ability: Pickup
Level: 8
- Tackle`,
    enemyName: 'YOUNGSTER',
    enemySprite: 'youngster',
    bag: 'poke_ball: 3',
  },
  {
    id: 'passives-gen3', category: 'extras', name: 'Gen 3 passives', generation: 3, format: 'single', type: 'trainer', seed: 10,
    passives: '1',
    description: 'PokeRogue passives for everyone (Passives: everyone): a second ability next to each Pokémon\'s own, from PokeRogue\'s species table or a Passive: line. Golbat\'s is Intimidate (its ability is Inner Focus); Mew\'s Passive: Huge Power doubles its Attack; the enemy Zubat\'s Passive: None turns its Intimidate off. A passive\'s ability:show event has passive: true (Open in Phaser: its ability bar is tagged PASSIVE). Abilities later than Gen 3 (Bulbasaur\'s Grassy Surge) do nothing here.',
    player: `Golbat
Ability: Inner Focus
Level: 30
- Wing Attack
- Bite
- Confuse Ray

Mew
Level: 30
Ability: Synchronize
Passive: Huge Power
- Tackle
- Earthquake`,
    enemy: `Golbat
Ability: Inner Focus
Level: 29
- Wing Attack
- Bite

Zubat
Ability: Inner Focus
Level: 27
Passive: None
- Leech Life
- Supersonic`,
    enemyName: 'HIKER',
  },
];

/** @param {string} id */
export const presetById = id => PRESETS.find(p => p.id === id) ?? null;
