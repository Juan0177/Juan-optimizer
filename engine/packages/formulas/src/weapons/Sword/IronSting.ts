import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'IronSting' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'InfusionStinger')
export const eleDmgDealtStack = range(1, 2)
const allDmgInc = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
export const all_dmg_ = prod(
  lookup(
    condPassive,
    objKeyMap(eleDmgDealtStack, (i) => constant(i)),
    naught
  ),
  subscript(input.weapon.refinement, allDmgInc)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
