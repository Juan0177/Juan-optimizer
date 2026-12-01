import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheAlleyFlash' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'ItinerantHero')
const bonusInc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const all_dmg_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, bonusInc, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
