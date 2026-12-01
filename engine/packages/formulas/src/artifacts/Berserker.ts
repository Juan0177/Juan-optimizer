import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  type Info,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'Berserker' satisfies ArtifactSetKey

const critRate_info: Info = { path: 'critRate_' }
export const set2 = greaterEq(
  input.artSet.Berserker,
  2,
  percent(0.12),
  critRate_info
)
export const [condPath, condNode] = cond(key, 'hp')
export const set4 = greaterEq(
  input.artSet.Berserker,
  4,
  equal('70', condNode, percent(0.24)),
  critRate_info
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    critRate_: sum(set2, set4),
  },
})
