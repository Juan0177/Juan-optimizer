import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'DragonsBane' satisfies WeaponKey

const dmgInc = [-1, 0.2, 0.24, 0.28, 0.32, 0.36]
export const [condPassivePath, condPassive] = cond(key, 'BaneOfFlameAndWater')
export const all_dmg_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, dmgInc)
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
