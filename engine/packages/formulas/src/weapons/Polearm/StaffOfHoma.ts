import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'StaffOfHoma' satisfies WeaponKey

const hpInc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atkInc = [-1, 0.008, 0.01, 0.012, 0.014, 0.016]
const lowHpAtkInc = [-1, 0.01, 0.012, 0.014, 0.016, 0.018]
export const hp_ = subscript(input.weapon.refinement, hpInc, { unit: '%' })
export const [condPassivePath, condPassive] = cond(key, 'RecklessCinnabar')
export const atk1 = infoMut(
  prod(
    subscript(input.weapon.refinement, atkInc, { unit: '%' }),
    input.premod.hp
  ),
  { path: 'atk' }
)
export const atk2 = infoMut(
  equal(
    input.weapon.key,
    key,
    equal(
      'on',
      condPassive,
      prod(
        subscript(input.weapon.refinement, lowHpAtkInc, { unit: '%' }),
        input.premod.hp
      ),
      { path: 'atk' }
    )
  ),
  { path: 'atk' }
)
export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      hp_,
    },
    total: {
      atk: sum(atk1, atk2),
    },
  },
  {
    atk2_: atk2,
  }
)
