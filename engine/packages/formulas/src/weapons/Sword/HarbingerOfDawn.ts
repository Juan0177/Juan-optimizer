import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HarbingerOfDawn' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'SkyPiercingMight')
const critRateSrc_ = [-1, 0.14, 0.175, 0.21, 0.245, 0.28]
export const critRate_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, critRateSrc_)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critRate_,
  },
})
