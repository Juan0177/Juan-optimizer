import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allElementKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  input,
  percent,
  tally,
} from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'DefendersWill' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.DefendersWill, 2, percent(0.3))

export const res_ = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_res_`,
  greaterEq(
    input.artSet.DefendersWill,
    4,
    greaterEq(tally[ele], 1, percent(0.3))
  ),
])

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    def_: set2,
    ...res_,
  },
})
