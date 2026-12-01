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

export const key = 'ObsidianCodex' satisfies ArtifactSetKey

export const [cond2NightsoulBlessingPath, cond2NightsoulBlessing] = cond(
  key,
  '2NightsoulBlessing'
)
export const set2_dmg_ = greaterEq(
  input.artSet.ObsidianCodex,
  2,
  equal(cond2NightsoulBlessing, 'on', percent(0.15))
)

export const [cond4NightsoulConsumePath, cond4NightsoulConsume] = cond(
  key,
  '4NightsoulConsume'
)
export const set4_critRate_ = greaterEq(
  input.artSet.ObsidianCodex,
  4,
  equal(cond4NightsoulConsume, 'on', percent(0.4))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    all_dmg_: set2_dmg_,
    critRate_: set4_critRate_,
  },
})
