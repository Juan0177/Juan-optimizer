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

export const key = 'RetracingBolide' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')

export const set2 = greaterEq(input.artSet.RetracingBolide, 2, percent(0.35))
export const set4NA = greaterEq(
  input.artSet.RetracingBolide,
  4,
  equal('on', condState, percent(0.4))
)
export const set4CA = greaterEq(
  input.artSet.RetracingBolide,
  4,
  equal('on', condState, percent(0.4))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    shield_: set2,
    normal_dmg_: set4NA,
    charged_dmg_: set4CA,
  },
})
