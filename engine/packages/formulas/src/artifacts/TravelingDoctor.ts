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

export const key = 'TravelingDoctor' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.TravelingDoctor, 2, percent(0.2))
export const heal = infoMut(
  greaterEq(
    input.artSet.TravelingDoctor,
    4,
    prod(percent(0.2), input.total.hp)
  ),
  { variant: 'heal' }
)

export const data: Data = dataObjForArtifactSheet(
  key,
  {
    premod: {
      incHeal_: set2,
    },
  },
  {
    heal,
  }
)
