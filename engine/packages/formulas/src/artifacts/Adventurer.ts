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

export const key = 'Adventurer' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.Adventurer, 2, 1000)
export const heal = infoMut(
  greaterEq(input.artSet.Adventurer, 4, prod(percent(0.3), input.total.hp)),
  { variant: 'heal' }
)

export const data: Data = dataObjForArtifactSheet(
  key,
  {
    premod: {
      hp: set2,
    },
  },
  {
    heal,
  }
)
