import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ThunderingFury' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.ThunderingFury, 2, percent(0.15))
export const overloaded_dmg_ = greaterEq(
  input.artSet.ThunderingFury,
  4,
  percent(0.4)
)
export const electrocharged_dmg_ = { ...overloaded_dmg_ }
export const superconduct_dmg_ = { ...overloaded_dmg_ }
export const hyperbloom_dmg_ = { ...overloaded_dmg_ }
export const aggravate_dmg_ = greaterEq(
  input.artSet.ThunderingFury,
  4,
  percent(0.2)
)
export const lunarcharged_dmg_ = { ...aggravate_dmg_ }
export const stellarconduct_dmg_ = { ...aggravate_dmg_ }

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    electro_dmg_: set2,
    overloaded_dmg_,
    electrocharged_dmg_,
    lunarcharged_dmg_,
    superconduct_dmg_,
    hyperbloom_dmg_,
    aggravate_dmg_,
    stellarconduct_dmg_,
  },
})
