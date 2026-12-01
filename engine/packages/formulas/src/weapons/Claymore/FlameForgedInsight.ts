import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FlameForgedInsight' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')

const eleMasArr = [-1, 60, 75, 90, 105, 120]

export const eleMas = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
