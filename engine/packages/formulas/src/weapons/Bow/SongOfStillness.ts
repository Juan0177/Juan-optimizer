import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SongOfStillness' satisfies WeaponKey

const dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const [condAfterHealPath, condAfterHeal] = cond(key, 'afterHeal')
export const all_dmg_ = equal(
  condAfterHeal,
  'on',
  subscript(input.weapon.refinement, dmg_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
