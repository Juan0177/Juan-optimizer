import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ADayCarvedFromRisingWinds' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet[key], 2, 0.18, {
  path: 'atk_',
})

export const [condSet4Path, condSet4] = cond(key, 'set4')
export const set4Cond = greaterEq(
  input.artSet[key],
  4,
  equal(condSet4, 'on', 0.25, { path: 'atk_' })
)
export const set4Hex = greaterEq(
  input.artSet[key],
  4,
  equal(condSet4, 'on', equal(input.flags.isHexerei, 1, 0.2))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: sum(set2, set4Cond),
    critRate_: set4Hex,
  },
})
