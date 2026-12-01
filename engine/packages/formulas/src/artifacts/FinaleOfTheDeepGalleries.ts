import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, equal, greaterEq, input } from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'FinaleOfTheDeepGalleries' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.FinaleOfTheDeepGalleries, 2, 0.15)

export const [cond0EnergyNoNormalPath, cond0EnergyNoNormal] = cond(
  key,
  '0EnergyNoNormal'
)
export const [cond0EnergyNoBurstPath, cond0EnergyNoBurst] = cond(
  key,
  '0EnergyNoBurst'
)
export const set4_normal_dmg_ = greaterEq(
  input.artSet.FinaleOfTheDeepGalleries,
  4,
  equal(cond0EnergyNoBurst, 'on', 0.6)
)
export const set4_burst_dmg_ = greaterEq(
  input.artSet.FinaleOfTheDeepGalleries,
  4,
  equal(cond0EnergyNoNormal, 'on', 0.6)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    cryo_dmg_: set2,
    normal_dmg_: set4_normal_dmg_,
    burst_dmg_: set4_burst_dmg_,
  },
})
