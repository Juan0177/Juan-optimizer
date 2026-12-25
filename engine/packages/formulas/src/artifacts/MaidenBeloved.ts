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

export const key = 'MaidenBeloved' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')
export const set2 = greaterEq(input.artSet.MaidenBeloved, 2, percent(0.15))
const set4TallyWrite = greaterEqStr(
  input.artSet.MaidenBeloved,
  4,
  equalStr(condState, 'on', input.charKey)
)
export const [set4, set4Inactive] = nonStackBuff(
  'maiden4',
  'incHeal_',
  percent(0.2)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    heal_: set2,
  },
  teamBuff: {
    premod: {
      incHeal_: set4,
    },
    nonStacking: {
      maiden4: set4TallyWrite,
    },
  },
})
