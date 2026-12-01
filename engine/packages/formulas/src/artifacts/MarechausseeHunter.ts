import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'MarechausseeHunter' satisfies ArtifactSetKey

export const set2_normal_dmg_ = greaterEq(
  input.artSet.MarechausseeHunter,
  2,
  0.15
)
export const set2_charged_dmg_ = { ...set2_normal_dmg_ }

export const [condSet4Path, condSet4] = cond(key, 'set4')
export const stacksArr = range(1, 3)
export const set4_critRate_ = greaterEq(
  input.artSet.MarechausseeHunter,
  4,
  lookup(
    condSet4,
    objKeyMap(stacksArr, (stack) => constant(stack * 0.12)),
    naught
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    normal_dmg_: set2_normal_dmg_,
    charged_dmg_: set2_charged_dmg_,
    critRate_: set4_critRate_,
  },
})
