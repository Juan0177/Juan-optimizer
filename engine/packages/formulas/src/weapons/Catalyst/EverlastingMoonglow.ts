import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'EverlastingMoonglow' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const hp_conv = [-1, 0.01, 0.015, 0.02, 0.025, 0.03]
export const normal_dmgInc = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, hp_conv, { unit: '%' }),
    input.premod.hp
  )
)
const heal_arr = data_gen.refinementBonus.heal_
if (!heal_arr)
  throw new Error(`data_gen.refinementBonus.heal_ for ${key} was undefined`)
export const heal_ = subscript(input.weapon.refinement, heal_arr)
export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      normal_dmgInc,
      heal_,
    },
  },
  {
    normal_dmgInc,
  }
)
