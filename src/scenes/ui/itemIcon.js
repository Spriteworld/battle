// Icons that failed to load: drawn as the question mark from then on, without asking the server again.
const _missingIcons = new Set();

/** Items drawn with another's icon, having none of their own. */
const SHARED_ICONS = { sky_chart: 'town_map' };

/**
 * An item's icon (`worlds/_base/items/icons`, scripts/extract_item_icons.py): by its id, a TM or HM by its number
 * (`hm01_cut` → hm01.png), any mart's key as the Storage Key, the Sky Chart as the Town Map, the question mark for an item without one. The battle's
 * bag and character's bag, shop and item-get box draw it.
 * @param {string} id
 * @returns {{key: string, path: string, name: string}}
 */
export function itemIcon(id) {
  const tm = /^(tm|hm)(\d+)/.exec(id ?? '');
  let name = tm ? tm[1] + tm[2] : /_mart_key$/.test(id ?? '') ? 'storage_key' : (SHARED_ICONS[id] ?? (id || 'question_mark'));
  if (_missingIcons.has(name)) name = 'question_mark';
  return { key: `item-icon-${name}`, path: `items/icons/${name}.png`, name };
}

/** Remember that an item's icon couldn't be loaded: `itemIcon` gives the question mark for it from then on. */
export function markIconMissing(id) {
  _missingIcons.add(itemIcon(id).name);
}

/**
 * A pocket's icon (`worlds/_base/ui/bag`, Pokémon Essentials' pocket icons: scripts/extract_pocket_icons.py): the
 * open pocket's coloured tile, or the grey icon of one that isn't.
 * @param {string} name - 'items', 'medicine', 'poke_balls', 'tms_hms', 'key_items'
 * @param {boolean} open
 */
export function pocketIcon(name, open) {
  const file = `pocket_${name}${open ? '' : '_off'}`;
  return { key: `bag-${file}`, path: `ui/bag/${file}.png` };
}
