import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Emberwell' satisfies WeaponKey

const atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const stellar_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const [condReactPath, condReact] = cond(key, 'react')
export const [condStellarPath, condStellar] = cond(key, 'stellar')
export const react_atk_ = equal(
  'on',
  condReact,
  subscript(input.weapon.refinement, atk_arr)
)
export const stellar_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_dmg_`,
    equal(
      'on',
      condStellar,
      subscript(input.weapon.refinement, stellar_dmg_arr)
    ),
  ]
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: react_atk_,
    ...stellar_stellar_dmg_obj,
  },
})
