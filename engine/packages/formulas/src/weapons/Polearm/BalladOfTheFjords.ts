import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { greaterEq, input, subscript, tally } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BalladOfTheFjords' satisfies WeaponKey

const eleMasArr = [-1, 120, 150, 180, 210, 240]
export const eleMas = greaterEq(
  tally.ele,
  3,
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
