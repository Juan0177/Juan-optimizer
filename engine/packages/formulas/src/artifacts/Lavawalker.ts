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

export const key = 'Lavawalker' satisfies ArtifactSetKey

export const [condStatePath, condState] = cond(key, 'state')
export const set2 = greaterEq(input.artSet.Lavawalker, 2, percent(0.4))
export const set4 = greaterEq(
  input.artSet.Lavawalker,
  4,
  equal('on', condState, percent(0.35))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    pyro_res_: set2,
    all_dmg_: set4,
  },
})
