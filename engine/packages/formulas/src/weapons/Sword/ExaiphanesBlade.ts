import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  allElementKeys,
  allTravelerKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond, condReadNode } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ExaiphanesBlade' satisfies WeaponKey

export const isTraveler = lookup(
  input.charKey,
  objKeyMap(allTravelerKeys, () => constant(1)),
  naught
)

export const [condPassivePath, condPassive] = cond(key, 'passive')
// (game text: 16/20/24/32/40%)
const atk_arr = [-1, 0.16, 0.2, 0.24, 0.32, 0.4]
const critDMG_arr = [-1, 0, 0.06, 0.06, 0.06, 0.06]
export const atk_ = equal(
  isTraveler,
  1,
  equal('on', condPassive, subscript(input.weapon.refinement, atk_arr))
)
// The Traveler's own resonance conditionals (the rotation simulation turns all seven on)
const numEleRes = sum(
  ...allElementKeys.map((ele) =>
    equal(condReadNode(['Traveler', `traveler${ele}`]), 'on', 1)
  )
)
// (R2+, permanent: not part of the after-hit ATK bonus, as kqmsim exaiphanesblade.go)
export const critDMG_ = equal(
  isTraveler,
  1,
  prod(
    subscript(input.weapon.refinement, critDMG_arr, { unit: '%' }),
    numEleRes
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    critDMG_,
  },
})
