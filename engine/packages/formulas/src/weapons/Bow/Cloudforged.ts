import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Cloudforged' satisfies WeaponKey

const eleMas_arr = [-1, 40, 50, 60, 70, 80]
export const energyStacksArr = range(1, 2)
export const [condEnergyStacksPath, condEnergyStacks] = cond(
  key,
  'energyStacks'
)
export const eleMas = lookup(
  condEnergyStacks,
  objKeyMap(energyStacksArr, (stack) =>
    prod(subscript(input.weapon.refinement, eleMas_arr), stack)
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
