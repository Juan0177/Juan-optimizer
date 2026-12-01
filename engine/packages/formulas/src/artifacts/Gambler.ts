import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'Gambler' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.Gambler, 2, percent(0.2))

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    skill_dmg_: set2,
  },
})
