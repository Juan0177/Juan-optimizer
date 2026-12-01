import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'NymphsDream' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.NymphsDream, 2, 0.15, {
  path: 'hydro_dmg_',
})

export const [condSet4Path, condSet4] = cond(key, 'set4')
export const stacksArr = range(1, 3)
const atk_arr = [0.07, 0.16, 0.25]
const hydro_dmg_arr = [0.04, 0.09, 0.15]
export const set4_atk_ = greaterEq(
  input.artSet.NymphsDream,
  4,
  lookup(
    condSet4,
    objKeyMap(stacksArr, (stack) => constant(atk_arr[stack - 1])),
    naught
  )
)
export const set4_hydro_dmg_ = greaterEq(
  input.artSet.NymphsDream,
  4,
  lookup(
    condSet4,
    objKeyMap(stacksArr, (stack) => constant(hydro_dmg_arr[stack - 1])),
    naught
  ),
  { path: 'hydro_dmg_' }
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    hydro_dmg_: sum(set2, set4_hydro_dmg_),
    atk_: set4_atk_,
  },
})
