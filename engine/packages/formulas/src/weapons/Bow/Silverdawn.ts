import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

// 7.3 beta weapon
export const key = 'Silverdawn' satisfies WeaponKey

const atk_arr = [-1, 0.4, 0.52, 0.64, 0.76, 0.88]
const stellar_critDMG_arr = [-1, 0.4, 0.52, 0.64, 0.76, 0.88]

// "White Crown's Bequest": 6s after using an Elemental Skill or Burst, +3s per Stellar Glimmer
// reaction (up to 8 times). The Energy regeneration has no stat effect and is not modelled.
export const [condBequestPath, condBequest] = cond(key, 'whiteCrownsBequest')
export const atk_ = equal(
  condBequest,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)
// Stellar Glimmer = Stellar-Conduct and Stellar Swirl
export const stellar_critDMG_obj = objKeyValMap(allStellarReactionKeys, (k) => [
  `${k}_critDMG_`,
  equal(
    condBequest,
    'on',
    subscript(input.weapon.refinement, stellar_critDMG_arr, { unit: '%' })
  ),
])

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    ...stellar_critDMG_obj,
  },
})
