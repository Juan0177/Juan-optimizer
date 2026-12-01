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

export const key = 'BloodstainedChivalry' satisfies ArtifactSetKey

export const set2 = greaterEq(
  input.artSet.BloodstainedChivalry,
  2,
  percent(0.25)
)
export const [condPath, condNode] = cond(key, 'defeat')
export const set4Charged = greaterEq(
  input.artSet.BloodstainedChivalry,
  4,
  equal('hit', condNode, percent(0.5))
)
export const set4StamDec = greaterEq(
  input.artSet.BloodstainedChivalry,
  4,
  equal('hit', condNode, percent(1))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    physical_dmg_: set2,
    charged_dmg_: set4Charged,
    staminaChargedDec_: set4StamDec,
  },
})
