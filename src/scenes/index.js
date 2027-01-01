/**
 * Phaser scene layer entry. Consumers register BattleScene with their game config; the UI parts (windows,
 * menus, message box, themes, input) are exported for reuse in other scenes (see docs/UI.md).
 */
export { default as BattleScene, SCENE_KEY } from './BattleScene.js';
export { preloadBattleAssets } from './assets/preload.js';
export { default as EvolutionScene, EVOLUTION_SCENE_KEY } from './EvolutionScene.js';

// ─── Reusable UI ────────────────────────────────────────────────────────────
export { default as Window, drawFrame } from './ui/Window.js';
export { default as Menu } from './ui/Menu.js';
export { default as MessageBox } from './ui/MessageBox.js';
export { addText, setTextStyle, textStyle, shadowOffset, inkBounds, inkWidth, capsInk, capsCentreY, centreTextOn } from './ui/UiText.js';
export { moveCursor, scrollTop } from './ui/cursor.js';
export { genderMark, shownStatus } from './battle/infoBox.js';
export { outlinedTexture, placeIconOnInk, inkCentre, inkBox } from './ui/outlineTexture.js';
export {
  SCREEN_WIDTH, SCREEN_HEIGHT, TEXT_RESOLUTION, fitScreen, applyScreen, screenSize, clampFov,
  FOV_MIN, FOV_MAX, FOV_DEFAULT, MIN_FOV_ZOOM, MAX_FOV_GROWTH,
} from './ui/screen.js';
export {
  registerTheme, getTheme, themeKeys, themeForGeneration, resolveTheme, mergeTheme, skinWindow, windowStyle,
  themeTextures, hpColor, infoSelectedFill, DEFAULT_THEME,
} from './ui/themes.js';
export { DARK_TINT, darkPictures, isDarkTheme } from './ui/darkPictures.js';
export {
  KitPanel, ICON_ROW_OPEN, MESSAGE_H, TAB_H, CURSOR_BAR_MIX, tabCells, columnLayout, mixColor, gen3Caps,
} from './ui/KitPanel.js';
export { scrollBar, cursorInView, isScrolling, wheelScrolls } from './ui/scrollBar.js';
export { tapZone, hoverWash, onHover } from './ui/tapZone.js';
export { itemIcon, markIconMissing, pocketIcon } from './ui/itemIcon.js';
export { resolveVolume, DEFAULT_VOLUME, VOLUME_KEY } from './audio/volume.js';
export { loopFrom } from './audio/loopFrom.js';
export { playCry, cryAsset, cryModeFor, CRY_MODES } from './audio/cry.js';
export {
  default as InputController, actionForKey, actionForPadButton, actionForStick, UI_ACTION_EVENT, L_IS_A_KEY,
} from './input/InputController.js';
export { inputDevice, setInputDevice, padDevice, buttonName, keyHint, followDevice, onDeviceChange } from './input/buttonLabels.js';

// ─── Battle screen parts ────────────────────────────────────────────────────
export { battleLayout, compactInfos } from './battle/layout.js';
export { footOrigin } from './battle/spriteFeet.js';
export { createView, applyEvent, activeBattlers } from './battle/viewState.js';
export { stepsForEvent, EVENT_STEPS } from './battle/eventSteps.js';
export { default as CommandFlow } from './battle/commandFlow.js';
export {
  preloadBattle, musicFor, battleMusicAssets, startBattleMusic, playerSpritePath, battleSprites, pokemonSprite, pokemonIcon, ballSprite, typeIcon, categoryIcon, TYPES, GHOST_SPRITE,
} from './battle/assets.js';
export { moveDetails, moveExtras } from './battle/labels.js';
export { FEMALE_SPRITES, hasFemaleSprite } from './battle/femaleSprites.js';
export { default as BattleInfo } from './battle/BattleInfo.js';
export { default as AbilityBar } from './battle/AbilityBar.js';
export { default as SafariBox } from './battle/SafariBox.js';
export { default as BattleFieldView } from './battle/BattleFieldView.js';
export { drawHpBar, drawExpBar, drawStatusBadge, drawMarkBadge, drawPokerusMark, POKERUS_MARK } from './battle/unitFrame.js';

// ─── Party screens (shared with character; docs/SharedPartyUI.md) ─────────────
export { default as PartyScreen, BATTLE_PARTY_MENU, FIELD_PARTY_MENU } from './party/PartyScreen.js';
export { default as SummaryScreen, SUMMARY_PAGES } from './party/SummaryScreen.js';
export { default as LearnMoveScreen, learnMoveLayout } from './party/LearnMoveScreen.js';
export { default as MonCard, iconScale } from './party/MonCard.js';
export { default as MonDetailPane } from './party/MonDetailPane.js';
export {
  battlerToMonView, describeMove, eggMonView, eggHatchText, natureEffect, statRows, ivMax, natureName, STAT_LABELS, NATURE_COLORS,
  MARKS, marksText,
} from './party/monView.js';
export { partyLayout, cardLayout, summaryLayout, PARTY_METRICS } from './party/partyLayout.js';
export { ensureTexture, keepFirst, assetUrl } from './party/textureLoader.js';
export { PARTY_ART, loadPartyArt } from './party/partyArt.js';
export { default as BagScreen } from './battle/BagScreen.js';
export { default as FightMenu } from './battle/FightMenu.js';
