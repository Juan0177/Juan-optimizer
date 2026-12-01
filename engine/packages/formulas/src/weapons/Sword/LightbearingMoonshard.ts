import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'LightbearingMoonshard' satisfies WeaponKey

const def_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const def_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, def_arr)
)

export const [condPassivePath, condPassive] = cond(key, 'passive')
const lunarcrystallize_dmg_arr = [-1, 0.64, 0.8, 0.96, 1.12, 1.28]
export const lunarcrystallize_dmg_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, lunarcrystallize_dmg_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    def_,
    lunarcrystallize_dmg_,
  },
})
