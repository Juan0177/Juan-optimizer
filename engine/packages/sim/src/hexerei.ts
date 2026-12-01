import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/**
 * Hexerei characters (their sheets' `lockHomework` conditional: Witch's Homework done, which
 * gcsim takes by default, hexerei=1). The rotation writer turns it on for each of them: their
 * Witch's Homework bonuses apply alone, the Secret Rite effects only with two or more in the party
 * (the sheets' tally).
 */
export const HEXEREI_CHARACTERS: CharacterKey[] = [
  'Albedo',
  'Durin',
  'Fischl',
  'Klee',
  'Lohen',
  'Mona',
  'Nicole',
  'Prune',
  'Razor',
  'Sucrose',
  'Varka',
  'Venti',
]
