import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  input,
  min,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'EmblemOfSeveredFate' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.EmblemOfSeveredFate, 2, percent(0.2))

export const burstBonus = greaterEq(
  input.artSet.EmblemOfSeveredFate,
  4,
  min(percent(0.75), prod(percent(0.25), input.premod.enerRech_))
)

export const data: Data = dataObjForArtifactSheet(
  key,
  {
    premod: {
      enerRech_: set2,
      burst_dmg_: burstBonus,
    },
  },
  {
    burstBonus,
  }
)
