import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'OceanHuedClam' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.OceanHuedClam, 2, percent(0.15))
export const heal = infoMut(
  greaterEq(
    input.artSet.OceanHuedClam,
    4,
    prod(prod(percent(0.9), 30000), input.enemy.physical_resMulti_)
  ),
  { variant: 'physical' }
)

export const data: Data = dataObjForArtifactSheet(
  key,
  {
    premod: {
      heal_: set2,
    },
  },
  {
    heal,
  }
)
