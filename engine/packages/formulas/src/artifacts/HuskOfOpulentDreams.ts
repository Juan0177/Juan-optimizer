import { range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  type Info,
  input,
  lookup,
  naught,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'HuskOfOpulentDreams' satisfies ArtifactSetKey

export const [condStackPath, condStack] = cond(key, 'stack')
const def_info: Info = { path: 'def_' }
export const set2 = greaterEq(
  input.artSet.HuskOfOpulentDreams,
  2,
  percent(0.3),
  def_info
)
export const stackArr = range(1, 4)
export const set4Def = greaterEq(
  input.artSet.HuskOfOpulentDreams,
  4,
  lookup(
    condStack,
    Object.fromEntries(stackArr.map((i) => [i, percent(0.06 * i)])),
    naught
  ),
  def_info
)
export const set4Geo = greaterEq(
  input.artSet.HuskOfOpulentDreams,
  4,
  lookup(
    condStack,
    Object.fromEntries(stackArr.map((i) => [i, percent(0.06 * i)])),
    naught
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    def_: sum(set2, set4Def),
    geo_dmg_: set4Geo,
  },
})
