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

export const key = 'WanderersTroupe' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.WanderersTroupe, 2, 80)
export const set4 = greaterEq(
  input.artSet.WanderersTroupe,
  4,
  lookup(
    input.weaponType,
    { catalyst: percent(0.35), bow: percent(0.35) },
    naught
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    eleMas: set2,
    charged_dmg_: set4,
  },
})
