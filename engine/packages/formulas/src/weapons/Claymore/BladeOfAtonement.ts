import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BladeOfAtonement' satisfies WeaponKey

const eleMasArr = [-1, 64, 80, 96, 112, 128]
const atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const [condReactPath, condReact] = cond(key, 'react')
export const [condStellarPath, condStellar] = cond(key, 'stellar')
export const react_eleMas = equal(
  'on',
  condReact,
  subscript(input.weapon.refinement, eleMasArr)
)
export const stellar_atk_ = equal(
  'on',
  condStellar,
  subscript(input.weapon.refinement, atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: react_eleMas,
    atk_: stellar_atk_,
  },
})
