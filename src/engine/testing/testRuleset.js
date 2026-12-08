import { Mechanics } from '@spriteworld/pokemon-data';

/**
 * The battle ruleset of the test harnesses (BattleHarness, the fuzz, the dev harness): every format, in any
 * generation. Not a world's: a world's ruleset (config.ruleset) decides what its battles may be.
 */
export const TEST_RULESET = Object.freeze({ formats: Mechanics.ALL_FORMATS });
