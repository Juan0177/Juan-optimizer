import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AquaSimulacra' satisfies WeaponKey

const hp_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const dmg_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condPassivePath, condPassive] = cond(key, 'passive')

export const base_hp_ = subscript(input.weapon.refinement, hp_arr)
export const cond_dmg_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, dmg_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_: base_hp_,
    all_dmg_: cond_dmg_,
  },
})
