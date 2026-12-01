import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
} from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'GladiatorsFinale' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.GladiatorsFinale, 2, percent(0.18))
export const set4 = greaterEq(
  input.artSet.GladiatorsFinale,
  4,
  lookup(
    input.weaponType,
    { sword: percent(0.35), polearm: percent(0.35), claymore: percent(0.35) },
    naught
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    normal_dmg_: set4,
  },
})
