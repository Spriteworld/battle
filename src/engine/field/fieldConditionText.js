import { FIELD_CONDITION } from '@spriteworld/data';

/** Field condition → [started, ended] message keys. */
export const FIELD_TEXT = {
  [FIELD_CONDITION.TRICK_ROOM]: ['trickRoomStarted', 'trickRoomEnded'],
  [FIELD_CONDITION.MAGIC_ROOM]: ['magicRoomStarted', 'magicRoomEnded'],
  [FIELD_CONDITION.WONDER_ROOM]: ['wonderRoomStarted', 'wonderRoomEnded'],
  [FIELD_CONDITION.GRAVITY]: ['gravityStarted', 'gravityEnded'],
  [FIELD_CONDITION.ION_DELUGE]: ['ionDelugeStarted', null],
  [FIELD_CONDITION.FAIRY_LOCK]: ['fairyLockStarted', null],
  [FIELD_CONDITION.ELECTRIC_TERRAIN]: ['electricTerrainStarted', 'electricTerrainEnded'],
  [FIELD_CONDITION.GRASSY_TERRAIN]: ['grassyTerrainStarted', 'grassyTerrainEnded'],
  [FIELD_CONDITION.MISTY_TERRAIN]: ['mistyTerrainStarted', 'mistyTerrainEnded'],
  [FIELD_CONDITION.PSYCHIC_TERRAIN]: ['psychicTerrainStarted', 'psychicTerrainEnded'],
};
