import { range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  greaterEq,
  type Info,
  input,
  lookup,
  naught,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'CrimsonWitchOfFlames' satisfies ArtifactSetKey

export const [condStackPath, condStack] = cond(key, 'stack')
const pyro_dmg_info: Info = { path: 'pyro_dmg_' }
export const set2 = greaterEq(
  input.artSet.CrimsonWitchOfFlames,
  2,
  percent(0.15),
  pyro_dmg_info
)
export const set4Overload = greaterEq(
  input.artSet.CrimsonWitchOfFlames,
  4,
  percent(0.4)
)
export const set4Burning = { ...set4Overload }
export const set4Burgeon = { ...set4Overload }
export const set4Vape = greaterEq(
  input.artSet.CrimsonWitchOfFlames,
  4,
  percent(0.15)
)
export const set4Melt = { ...set4Vape }
export const stackArr = range(1, 3)
export const set4Pyro_dmg_ = greaterEq(
  input.artSet.CrimsonWitchOfFlames,
  4,
  lookup(
    condStack,
    Object.fromEntries(stackArr.map((i) => [i, percent((0.15 * i) / 2)])),
    naught
  ),
  pyro_dmg_info
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    pyro_dmg_: sum(set2, set4Pyro_dmg_),
    overloaded_dmg_: set4Overload,
    burning_dmg_: set4Burning,
    vaporize_dmg_: set4Vape,
    melt_dmg_: set4Melt,
    burgeon_dmg_: set4Burgeon,
  },
})
