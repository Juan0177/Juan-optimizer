import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'MartialArtist' satisfies ArtifactSetKey
export const [condStatePath, condState] = cond(key, 'state')

export const set2NA = greaterEq(input.artSet.MartialArtist, 2, percent(0.15), {
  path: 'normal_dmg_',
})
export const set2CA = greaterEq(input.artSet.MartialArtist, 2, percent(0.15), {
  path: 'charged_dmg_',
})
export const set4NA = greaterEq(
  input.artSet.MartialArtist,
  4,
  equal('on', condState, percent(0.25), { path: 'normal_dmg_' })
)
export const set4CA = greaterEq(
  input.artSet.MartialArtist,
  4,
  equal('on', condState, percent(0.25), { path: 'charged_dmg_' })
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    normal_dmg_: sum(set2NA, set4NA),
    charged_dmg_: sum(set2CA, set4CA),
  },
})
