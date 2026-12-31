import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import json from './example.json'

/** A known team with the numbers of its page (`tools/seo-builds/example.mjs` writes them) */
export const example = {
  ...json,
  members: json.members.map(({ character, sharePercent }) => ({
    character: character as CharacterKey,
    sharePercent,
  })),
}
export const exampleTeam = example.members.map(({ character }) => character)
