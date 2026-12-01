import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Deathmatch' satisfies WeaponKey

export const [condStackPath, condStack] = cond(key, 'stack')
const atkDefInc = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const atkInc = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
export const atk_ = lookup(
  condStack,
  {
    oneOrNone: subscript(input.weapon.refinement, atkInc, { unit: '%' }),
    moreThanOne: subscript(input.weapon.refinement, atkDefInc, { unit: '%' }),
  },
  naught
)
export const def_ = equal(
  condStack,
  'moreThanOne',
  subscript(input.weapon.refinement, atkDefInc, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    def_,
  },
})
