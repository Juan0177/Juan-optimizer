import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HaranGeppakuFutsu' satisfies WeaponKey

const passiveRefine = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const stack_normal_dmg_ = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condPath, condNode] = cond(key, 'HonedFlow')
export const passive_dmg_ = Object.fromEntries(
  allElementKeys.map((ele) => [
    `${ele}_dmg_`,
    subscript(input.weapon.refinement, passiveRefine, { path: `${ele}_dmg_` }),
  ])
)
export const normal_dmg_ = lookup(
  condNode,
  objKeyMap(range(1, 2), (i) =>
    prod(i, subscript(input.weapon.refinement, stack_normal_dmg_))
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    ...passive_dmg_,
    normal_dmg_,
  },
})
