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

export const key = 'DeepwoodMemories' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.DeepwoodMemories, 2, 0.15)

export const [condSet4Path, condSet4] = cond(key, 'set4')
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(condSet4, 'on', input.charKey)
)
export const [set4, set4Inactive] = nonStackBuff(
  'dm4',
  'dendro_enemyRes_',
  percent(-0.3)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    dendro_dmg_: set2,
  },
  teamBuff: {
    premod: {
      dendro_enemyRes_: set4,
    },
    nonStacking: {
      dm4: set4TallyWrite,
    },
  },
})
