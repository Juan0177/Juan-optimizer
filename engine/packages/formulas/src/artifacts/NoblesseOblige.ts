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

export const key = 'NoblesseOblige' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.NoblesseOblige, 2, percent(0.2))

export const [condSet4Path, condSet4] = cond(key, 'set4')
const set4TallyWrite = greaterEqStr(
  input.artSet.NoblesseOblige,
  4,
  equalStr(condSet4, 'on', input.charKey)
)
export const [set4, set4Inactive] = nonStackBuff('no4', 'atk_', percent(0.2))

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    burst_dmg_: set2,
  },
  teamBuff: {
    premod: {
      atk_: set4,
    },
    nonStacking: {
      no4: set4TallyWrite,
    },
  },
})
