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

export const key = 'DesertPavilionChronicle' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.DesertPavilionChronicle, 2, 0.15)

export const [condSet4Path, condSet4] = cond(key, 'set4')
export const atkSPD_ = greaterEq(
  input.artSet.DesertPavilionChronicle,
  4,
  equal(condSet4, 'on', percent(0.1))
)
export const normal_dmg_ = greaterEq(
  input.artSet.DesertPavilionChronicle,
  4,
  equal(condSet4, 'on', percent(0.4))
)
export const charged_dmg_ = { ...normal_dmg_ }
export const plunging_dmg_ = { ...normal_dmg_ }

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    anemo_dmg_: set2,
    atkSPD_,
    normal_dmg_,
    charged_dmg_,
    plunging_dmg_,
  },
})
