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

export const key = 'MaidenBeloved' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')
export const set2 = greaterEq(input.artSet.MaidenBeloved, 2, percent(0.15))
export const set4 = greaterEq(
  input.artSet.MaidenBeloved,
  4,
  equal('on', condState, percent(0.2))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    heal_: set2,
  },
  teamBuff: {
    premod: {
      incHeal_: set4,
    },
  },
})
