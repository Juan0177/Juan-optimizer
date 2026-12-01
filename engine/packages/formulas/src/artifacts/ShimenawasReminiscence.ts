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

export const key = 'ShimenawasReminiscence' satisfies ArtifactSetKey

export const [usedEnergyStatePath, usedEnergyState] = cond(key, 'usedEnergy')

export const set2 = greaterEq(
  input.artSet.ShimenawasReminiscence,
  2,
  percent(0.18)
)
export const set4Norm = greaterEq(
  input.artSet.ShimenawasReminiscence,
  4,
  equal('used', usedEnergyState, percent(0.5))
)
export const set4Charged = { ...set4Norm }
export const set4Plunge = { ...set4Norm }

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    normal_dmg_: set4Norm,
    charged_dmg_: set4Charged,
    plunging_dmg_: set4Plunge,
  },
})
