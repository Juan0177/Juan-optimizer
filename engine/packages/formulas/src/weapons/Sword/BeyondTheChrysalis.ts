import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BeyondTheChrysalis' satisfies WeaponKey

const critDMG_arr = [-1, 0.56, 0.72, 0.88, 1.04, 1.2]
const stellarswirl_dmg_arr = [-1, 0.36, 0.45, 0.54, 0.63, 0.72]

export const [condDevotionPath, condDevotion] = cond(key, 'devotion')
export const devotion_critDMG_ = equal(
  condDevotion,
  'on',
  subscript(input.weapon.refinement, critDMG_arr)
)
export const [codnDefiancePath, condDefiance] = cond(key, 'defiance')
export const defiance_stellarswirl_dmg_ = equal(
  condDefiance,
  'on',
  subscript(input.weapon.refinement, stellarswirl_dmg_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critDMG_: devotion_critDMG_,
    stellarswirl_dmg_: defiance_stellarswirl_dmg_,
  },
})
