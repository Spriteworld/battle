import { getMoveDef, Mechanics } from '@spriteworld/pokemon-data';
import BattleError from '../core/BattleError.js';

/** One of a battler's (up to four) moves, with its PP. */
export default class MoveSlot {
  /**
   * @param {number|string|{id:number|string, pp?:number, ppUps?:number}} spec
   * @param {number|object} generation - A generation, or a withFeatures object (battle.rules)
   */
  constructor(spec, generation) {
    const s = typeof spec === 'object' && spec !== null ? spec : { id: spec };
    const def = getMoveDef(s.id ?? s.name, generation);
    if (!def) throw new BattleError(`Unknown move "${s.id ?? s.name}" for generation ${Mechanics.genNumber(generation)}`);
    this.def = def;
    this.ppUps = s.ppUps ?? 0;
    this.maxPp = def.pp + Math.floor(def.pp / 5) * this.ppUps;
    this.pp = Math.min(s.pp ?? this.maxPp, this.maxPp);
  }

  get id() { return this.def.id; }
  get name() { return this.def.name; }
  get usable() { return this.pp > 0; }

  toSpec() {
    return { id: this.def.id, pp: this.pp, ppUps: this.ppUps };
  }
}
