import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'BlizzardStrayer' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')

export const set2 = greaterEq(input.artSet.BlizzardStrayer, 2, percent(0.15))
export const set4 = greaterEq(
  input.artSet.BlizzardStrayer,
  4,
  lookup(condState, { cryo: percent(0.2), frozen: percent(0.4) }, naught)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    cryo_dmg_: set2,
  },
  total: {
    critRate_: set4,
  },
})
