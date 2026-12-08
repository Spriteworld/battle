import { positionOf } from '../field/BattleField.js';

/** Payload fields that hold one battlerIndex besides `battlerIndex` itself; each gets `<field>Side` / `<field>Slot`. */
const REFERENCES = ['target', 'source', 'from'];

/**
 * Add each battler reference's side and slot to an event payload, so a renderer never decodes a
 * battlerIndex (they have gaps when the sides have different slot counts):
 * - `battlerIndex` → `side, slot`, placed right after it;
 * - `target` / `source` / `from` → `targetSide, targetSlot` …;
 * - `targets: battlerIndex[]` → `targetPositions: [{ side, slot }]`.
 * A benched Pokémon (`battlerIndex: -1`) and a `null` reference get nothing; a payload that
 * already has `side` / `slot` keeps its own values.
 * @param {object} [payload]
 * @returns {object|undefined}
 */
export function withPositions(payload) {
  if (!payload) return payload;
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    out[key] = value;
    if (!isIndex(value) && key !== 'targets') continue;
    if (key === 'battlerIndex') {
      const { side, slot } = positionOf(value);
      out.side = payload.side ?? side;
      out.slot = payload.slot ?? slot;
    } else if (REFERENCES.includes(key)) {
      const { side, slot } = positionOf(value);
      out[`${key}Side`] = side;
      out[`${key}Slot`] = slot;
    } else if (key === 'targets' && Array.isArray(value)) {
      out.targetPositions = value.map(positionOf);
    }
  }
  return out;
}

const isIndex = v => Number.isInteger(v) && v >= 0;
