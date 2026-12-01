import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'Instructor' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'set4')

export const set2 = greaterEq(input.artSet.Instructor, 2, 80)
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(condState, 'on', input.charKey)
)
export const [set4, set4Inactive] = nonStackBuff('inst4', 'eleMas', 120)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    eleMas: set2,
  },
  teamBuff: {
    premod: {
      eleMas: set4,
    },
    nonStacking: {
      inst4: set4TallyWrite,
    },
  },
})
