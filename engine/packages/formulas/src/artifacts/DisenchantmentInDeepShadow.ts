import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'DisenchantmentInDeepShadow' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')

export const set2 = greaterEq(
  input.artSet.DisenchantmentInDeepShadow,
  2,
  percent(0.18)
)
export const set4_superconduct_dmg_ = greaterEq(
  input.artSet.DisenchantmentInDeepShadow,
  4,
  percent(0.8)
)
export const set4_stellarconduct_dmg_ = greaterEq(
  input.artSet.DisenchantmentInDeepShadow,
  4,
  percent(0.4)
)
export const set4_critRate_ = greaterEq(
  input.artSet.DisenchantmentInDeepShadow,
  4,
  equal(condState, 'on', percent(0.16))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    superconduct_dmg_: set4_superconduct_dmg_,
    stellarconduct_dmg_: set4_stellarconduct_dmg_,
  },
  total: {
    critRate_: set4_critRate_,
  },
})
