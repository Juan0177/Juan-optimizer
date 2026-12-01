import {
  objKeyMap,
  objKeyValMap,
  objMap,
  range,
} from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equalStr,
  input,
  lookup,
  min,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'PeakPatrolSong' satisfies WeaponKey

export const odeStacksArr = range(1, 2)
export const [condOdeStacksPath, condOdeStacks] = cond(key, 'odeStacks')
const def_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const self_ele_dmg_arr = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
export const odeStacks_def_ = lookup(
  condOdeStacks,
  objKeyMap(odeStacksArr, (stack) =>
    prod(subscript(input.weapon.refinement, def_arr, { unit: '%' }), stack)
  ),
  naught
)
export const odeStacks_ele_dmg_ = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_dmg_`,
  lookup(
    condOdeStacks,
    objKeyMap(odeStacksArr, (stack) =>
      prod(
        subscript(input.weapon.refinement, self_ele_dmg_arr, { unit: '%' }),
        stack
      )
    ),
    naught
  ),
])

export const [condOdeMaxedPath, condOdeMaxed] = cond(key, 'odeMaxed')
const ele_dmg_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const defFactor = prod(min(input.total.def, 3200), 1 / 1000)
const nonstackWrite = equalStr(condOdeMaxed, 'on', input.charKey)
export const ele_dmg_ = objKeyValMap(allElementKeys, (key) => [
  `${key}_dmg_`,
  nonStackBuff(
    'patrol',
    `${key}_dmg_`,
    prod(
      defFactor,
      subscript(input.weapon.refinement, ele_dmg_arr, { unit: '%' })
    )
  ),
])

export const data = dataObjForWeaponSheet(key, {
  premod: {
    def_: odeStacks_def_,
    ...odeStacks_ele_dmg_,
  },
  teamBuff: {
    premod: objMap(ele_dmg_, (nodes) => nodes[0]), // First node is active node
    nonStacking: {
      patrol: nonstackWrite,
    },
  },
})
