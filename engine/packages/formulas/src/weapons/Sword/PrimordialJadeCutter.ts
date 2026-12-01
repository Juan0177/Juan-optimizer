import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'PrimordialJadeCutter' satisfies WeaponKey

const hpSrc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atkSrc = [-1, 0.012, 0.015, 0.018, 0.021, 0.024]
export const hp_ = subscript(input.weapon.refinement, hpSrc)
export const atk = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, atkSrc, { unit: '%' }),
    input.premod.hp
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      hp_,
    },
    total: {
      atk,
    },
  },
  {
    atk,
  }
)
