import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'TenacityOfTheMillelith' satisfies ArtifactSetKey

export const hp_ = greaterEq(
  input.artSet.TenacityOfTheMillelith,
  2,
  percent(0.2)
)
export const [condPath, condNode] = cond(key, 'skill')
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(condNode, 'cast', input.charKey)
)
export const [set4Atk, set4AtkInactive] = nonStackBuff(
  'totm4',
  'atk_',
  percent(0.2)
)
export const [set4Shield, set4ShieldInactive] = nonStackBuff(
  'totm4',
  'shield_',
  percent(0.3)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    hp_,
  },
  teamBuff: {
    premod: {
      atk_: set4Atk,
      shield_: set4Shield,
    },
    nonStacking: {
      totm4: set4TallyWrite,
    },
  },
})
