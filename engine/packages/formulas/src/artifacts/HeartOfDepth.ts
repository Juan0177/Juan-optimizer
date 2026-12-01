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

export const key = 'HeartOfDepth' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.HeartOfDepth, 2, percent(0.15))
export const [condPath, condNode] = cond(key, 'skill')
export const set4Norm = greaterEq(
  input.artSet.HeartOfDepth,
  4,
  equal('cast', condNode, percent(0.3))
)
export const set4Charged = { ...set4Norm }

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    hydro_dmg_: set2,
    normal_dmg_: set4Norm,
    charged_dmg_: set4Charged,
  },
})
