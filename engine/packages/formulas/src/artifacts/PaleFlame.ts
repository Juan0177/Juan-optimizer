import { range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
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

export const key = 'PaleFlame' satisfies ArtifactSetKey

export const [condStackPath, condStack] = cond(key, 'stacks')

const physical_dmg_info: Info = { path: 'physical_dmg_' }
export const set2 = greaterEq(
  input.artSet.PaleFlame,
  2,
  percent(0.25),
  physical_dmg_info
)

export const stackArr = range(1, 2)
export const set4Atk = greaterEq(
  input.artSet.PaleFlame,
  4,
  lookup(
    condStack,
    Object.fromEntries(stackArr.map((i) => [i, percent(0.09 * i)])),
    naught
  )
)
export const set4Phys = greaterEq(
  input.artSet.PaleFlame,
  4,
  lookup(
    condStack,
    Object.fromEntries(stackArr.map((i) => [i, equal(i, 2, percent(0.25))])),
    naught
  ),
  physical_dmg_info
)
export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    physical_dmg_: sum(set2, set4Phys),
    atk_: set4Atk,
  },
})
