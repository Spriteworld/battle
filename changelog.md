# Changelog

All notable changes to the battle engine, newest first. Built from the git history.

## 2027-01-01
- **87 new moves: Gen 9's and Legends: Arceus's**, like Tera Blast, Salt Cure, Rage Fist, Revival Blessing and Shed Tail. They only appear in Gen 9 battles.
  - Gen 9 has its own move list. 81 moves that Scarlet / Violet dropped are gone from it, Hail among them (use Snowscape), and 14 that Sword / Shield dropped are back. 12 older moves have their Gen 9 numbers.
  - Gen 9 level-up, TM and egg moves include the new ones.
  - 85 play PokeRogue's animations. Snowscape plays Hail's and Tera Blast plays Hidden Power's.
  - Revival Blessing asks which fainted Pokémon to bring back (`switch` request, reason `revive`).
  - Order Up is a plain hit, as Commander isn't in the game, and Stellar Tera Starstorm hits one foe in doubles.
- **Moves follow their own games in Gens 4 to 8.** Gens 4 and 5 are checked against Platinum and Black 2 / White 2 by a test. Apart from binding moves (below), Gens 1 to 3, and so Kanto, play as before.
  - About 70 moves had another generation's flags (contact, sound, Protect, Magic Coat …), priority, target or effect, like Extreme Speed, Fake Out, Crunch and Minimize.
  - Wrap, Bind, Fire Spin, Clamp, Whirlpool and Sand Tomb hurt 2 to 5 times in Gens 2 and 3, as in Crystal and Emerald. They stopped one turn early, and the shortest did 1.
  - Disable, Encore, Taunt, Uproar and binding moves last as long as they should, and binding moves take 1/8 a turn from Gen 6.
  - Protect used in a row halves its chance in Gen 5, and cuts it to a third from Gen 6.
  - Jump Kick and High Jump Kick crash for the right damage, and crash into a Pokémon they can't affect too.
  - Struggle costs a quarter of max HP. Spite always takes 4 PP. Spit Up is 100 power a level. Stockpile and Charge raise defences.
  - From Gen 5, Growth raises Attack too, by more in sun, and Minimize raises evasion by two.
  - Rapid Spin clears Toxic Spikes, Stealth Rock and Sticky Web, and raises Speed from Gen 8.
  - Sound moves go through a Substitute from Gen 6. Sheer Cold does nothing to Ice types from Gen 7.
  - Reckless boosts Flare Blitz, Volt Tackle, Head Smash and the other strong recoil moves. It missed them.
- In the bag, ▲ from the top of a pocket goes to the bottom, and ▼ from the bottom to the top.
- Surf's wave washes over the Pokémon it hits, and its user rides in front of it. It passed behind the target. Muddy Water, Sludge Wave and Splishy Splash do the same.
- From Gen 8, Teleport switches its user out, in trainer battles too. It fails with no one to send in, and a wild Pokémon still flees.
- Pokémon come out of the ball they were caught in. They all came out of a POKé BALL.
- A Pokémon that runs from a battle makes FireRed's fleeing sound.
- A Pokémon that levels up where it was met grows friendlier by one more (`field.place`).
- `options.alwaysCatch` works on the ball thrown after a raid too.
- A battle with `player.trainers` also reports `roamer` and `safariBalls` in its result.

## 2026-12-31
- Using an item in battle makes a sound, as in FireRed: potions, status heals, Ethers and X items, yours and a trainer's.
- Battle music no longer stops partway through a long battle: every track loops, and it fades out as the battle closes (`fadeMusic(ms)`) instead of cutting off.
- `Menu` takes `onPick(index)`, so a menu that isn't waiting on `select()` can be clicked; right click gives `null`.
- **Move animations land on the Pokémon they hit when the enemy uses them.** About 60 were drawn beside it, Close Combat, Shadow Sneak, Drill Run, Horn Drill, Steam Eruption and Mega Kick among them. A few of your own Pokémon's were too, like Petal Dance and Round.
- CHANGE MOVES opens beside the party's cards, where the POKéMON's details are, with each move's type, category, power, accuracy and description. It was a menu over the whole screen.
- The SKY CHART has the TOWN MAP's icon.
- Swapping two Pokémon on the party screen slides both cards off the side and back in each other's place (`slideMs`; 0 for none).
- Battle effects stay inside the battle area. In a window of another shape, move animations could run over the bars round it.
- **Dig's second turn comes up under the Pokémon using it.** Its hole opened in the middle of the screen, and an enemy sank towards the middle as it came up.
- Seismic Toss's stars fill the whole screen, with no gaps at the sides or lines through them. Extreme Evoboost, Luster Purge, Origin Pulse, Pulverizing Pancake and Searing Shot had the same gaps.
- Fake Out and First Impression work again on the first turn after the user switches in.
- **Dig's and Dive's second turn play where the Pokémon is.** It came up in the middle of the screen; now it comes up out of its own hole.
- Learning a move by level-up shows each move's own category when the world has the physical / special split: Leaf Blade is physical there, as on the fight menu.
- With an Exp. Share for the whole party, the Pokémon that didn't fight get one message: "The rest of the team gained 120 EXP. Points!" ("up to" when they got different amounts).
- The screen for forgetting a move has a DON'T LEARN row.
- Learning a move by level-up with four known asks "Delete a move to make room for …?" first. YES shows the moves; NO asks whether to stop learning it.
- The mouse wheel scrolls any list with a scroll bar, three rows a notch, wherever the mouse is.
- A RARE CANDY asks about the new move when the POKéMON already has four, as levelling up in battle does. It used to be lost. The question now stays on screen while you pick YES or NO, for move tutors too.
- Learning a move outside battle uses the POKéMON's nickname.
- CHANGE MOVES writes moves in capitals, as everywhere else.
- With Change Moves on, CHANGE MOVES is in every POKéMON's menu, and says so when it has no other moves to use. It used to be missing for those.
- Move Split says which generations each choice is from.

## 2026-12-30
- A mart's key has the Storage Key's icon.
- The summary shows the marks a Pokémon was given in the PC (`markings`).
- Key hints show the buttons of the device played with last: keyboard, Xbox or PlayStation (`input/buttonLabels.js`; `KitPanel.hintOn`).
- The party list's cards and their ground are dark under a dark window theme; so is the ground behind learning a move.
- The POKéMON summary is dark under a dark window theme (`ui/darkPictures.js`, moved here from character).
- The quick ball button is taller, with a bigger ball.
- Every battle starts with the cursor on FIGHT, not where the last battle left it.
- `ScriptedBattle`: narration (`say`) left at the end of a script is shown as the battle ends.
- A wild Pokémon of a species you have caught has a small ball under its name.
- Cancel on the commands of a wild battle (or the Safari Zone's) moves the cursor to RUN.
- The ball on the quick ball button is half the size, and its box is smaller to match.
- Launch data `ballButton` puts a quick ball button beside the command menu in wild battles: R (or a click) throws the last ball used, and ◄ ► while it is held change it.
- The R key is the controller's R: the bag's next pocket and the summary's next page.
- Static, Flame Body, Poison Point, Effect Spore and Poison Touch show the ability bar when they give a status.
- A Pokémon behind a Substitute shows at 30% with the doll in front of it, and hits and move animations go for the doll. It comes out from behind it to attack.
- Transform and form changes (Castform) play the games' mosaic instead of swapping the picture at once.
- The arrow keys and a controller can pick the BACK button: Up from the top row of moves (or of a later Pokémon's commands), or past the first or last target.
- In a double battle, picking a target says how the move does against each foe.
- Hidden Power is rated by the type it really has. With Move Info on, the FIGHT menu and the summary show that type and its power, and whether it is physical or special (by its type in Gen 2 and 3, always special from Gen 4).
- The `trapAndWonderGuard` battle feature can turn off Shadow Tag, Arena Trap, Magnet Pull and Wonder Guard.
- Long lists have a scroll bar to drag in place of the ▲ ▼ marks: the bag, and any menu with more rows than fit.
- Tabs, pocket icons, the bag's keys box, BACK and a list's ▲ ▼ light up under the mouse. BACK already did in the dark theme, but not in the light one.
- The tabs of a Pokémon's summary, and the pocket icons in the bag, open with a click or a tap.
- Pokémon in Kanto learn FireRed's moves as they level up: they learned Emerald's, so Charmander never got Metal Claw.

## 2026-12-29
- On a controller, L and R change the bag's pocket and the summary's page. With the game's L=A option on, L confirms instead.
- A Pokémon can fight at a level other than its own: only its level and stats change for the battle, and it still gains EXP, learns moves and evolves by its own level.
- The Pokémon summary's tabs look like tabs: the open one is part of its page, the others sit behind it.
- New Game Controls option, Change Moves: pick CHANGE MOVES on a Pokémon in the party to swap in any move it, or what it evolved from, learns by its level.

## 2026-12-28
- Throwing a Poké Ball looks and sounds like it does in FireRed: the ball opens in its own burst of particles, draws the Pokémon in, bounces, rocks, and clicks shut with stars or bursts open again. A trainer knocks the ball away, and a ghost dodges it.
- Catching a Pokémon plays FireRed's catch fanfare and music.
- 113 more trainers' battle art and six back sprites, from FireRed and Emerald, for the test harness to pick from. A plain name is FireRed's picture, and `_emerald` is Emerald's.
- The result of a battle says how each of your fallen Pokémon went down, and against which foe.
- Move Info shows as small coloured labels above the moves in the FIGHT menu, in place of a line of text. Hovering one explains it.
- Menu options and messages sit in the middle of their windows instead of near the top.
- The party screen and summary look like FireRed's.
- Evolving has the rest of FireRed's music and sounds: a jingle before it, one for each part, and a fanfare for the new form.
- Move Info and Move Effectiveness are on the Battle tab of the options.

## 2026-12-27
- A game can mark a Pokémon's party card with a word, such as EVOLVE.
- Moves have their own animations and sounds, from PokeRogue. Move Animations in the Battle options turns them off. A Pokémon using Fly or Dig is out of sight until it strikes.
- Evolving looks like it does in FireRed: a burst of light, spirals of sparkles, the two shapes growing and shrinking in turns, and a white flash.
- Added the `legendsStatus` battle feature: Pokémon get frostbite instead of freezing and become drowsy instead of falling asleep, and can still act.
- A wild Pokémon can battle beside a trainer, against one or two of your Pokémon. Both have to be beaten, and the wild one can't be caught.
- Fixed: a double battle could freeze as two Pokémon came out, if the first one's cry was a short one.
- Levelling up shows the stats gained, then the new totals, for Pokémon that aren't in the battle too.
- Added Move Info to Game Controls: the FIGHT menu, the summaries and learning a move can say more about a move: its priority, contact, critical hits, effect chance and how many it hits.
- Added Move Effectiveness to Game Controls: the FIGHT menu can say how well each move does against the foe, always, only against Pokémon you've caught, or never.
- Battle music with an intro repeats from after it.
- Fixed: after you lose, the trainer stands beside their Pokémon, not behind it.
- Learning a move with four already known has its own screen, with the details of the move to forget and of the new one.
- Catching a Pokémon plays the victory music.
- A game can ask about a caught Pokémon (its nickname) before the battle ends, and start the battle music before the battle appears.
- Rain, snow, sand and the other weather stay inside the battle screen.
- The bag looks like the one in the menu: pockets for items, medicine and Poké Balls, with each item's icon and what it does.
- A game can make Struggle always hit, as from Gen 4 on.
- A Pokémon at the level cap has its level in another colour, in its battle info box and on the party screens.
- New weather a map can have: mist, wind and volcanic ash (it hurts all but Fire types each turn, and can burn them). A battle can start in any weather, whatever its generation.
- Strong winds from the map last the whole battle.
- Random movesets now change the moves every kind of Pokémon learns as it levels up, so your own Pokémon and gym leaders have them too. The setting is called Movesets, in the Randomizer settings on New Game.
- Added Struggle Always Hits to Game Controls, on for Kanto. Off, it can miss, as in FireRed.

## 2026-12-26
- Every Pokémon has a cry, up to Gen 9.
- Moves can be reordered.
- Added female sprites.
- Extended scripted battles.
- Certain animations can be skipped.

## 2026-12-15
- Added Terastallization: the battle phase, type data and visual effects.
- Added a Showdown replay page.
- Fixed some small bugs.

## 2026-12-14
- Fixed text sometimes showing three lines instead of two.
- Updated the party summary to match the overworld.

## 2026-12-13
- Battles can now be lost, starting with the first Kanto rival fight.
- Added damage numbers.
- Added events for damage, healing and substitute damage.
- Switched to the data package's damage calculation.
- Fixed some ability issues.
- Shedinja now always has 1 HP.
- Added new tests.

## 2026-12-09
- Updated references to the other packages.

## 2026-12-08
- First commit of the battle engine, with a Phaser battle scene on top.
- Covers Gen 1–3 rules, with later rules as optional features.
- Supports single, double, triple, horde, raid and boss battles.
- Includes weather, trainer AI, catching, EXP and evolution.
- Includes the party and summary screens, and a battle test harness.
