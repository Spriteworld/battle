/**
 * Headless battle engine entry. Nothing under src/engine/ may import phaser
 * (enforced by src/engine/noPhaser.test.js).
 */
export const ENGINE_VERSION = '0.1.0';

export { default as Battle } from './Battle.js';
export { default as ScriptedBattle, firstChoice } from './ScriptedBattle.js';
export { default as BattleError } from './core/BattleError.js';
export { default as BattleRng } from './core/BattleRng.js';
export { default as EventLog } from './core/EventLog.js';
export { default as Phase } from './core/Phase.js';
export { default as PhaseQueue } from './core/PhaseQueue.js';
export { default as Battler } from './field/Battler.js';
export { default as BattleSide } from './field/BattleSide.js';
export { default as BattleField, battlerIndexOf, sideOfIndex, slotOfIndex } from './field/BattleField.js';
export { normalizeConfig } from './config.js';
export { aiItemType, normalizeTrainerItems, MAX_TRAINER_ITEMS } from './ai/trainerItems.js';
export { MESSAGES, format as formatMessage } from './text/messages.js';
