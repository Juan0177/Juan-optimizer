import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ResolutionOfSojourner' satisfies ArtifactSetKey

export const set2 = greaterEq(
  input.artSet.ResolutionOfSojourner,
  2,
  percent(0.18)
)
export const set4 = greaterEq(
  input.artSet.ResolutionOfSojourner,
  4,
  percent(0.3)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    charged_critRate_: set4,
  },
})
