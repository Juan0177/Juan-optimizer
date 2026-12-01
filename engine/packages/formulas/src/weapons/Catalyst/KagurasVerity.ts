import { range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'KagurasVerity' satisfies WeaponKey

export const [condPath, condNode] = cond(key, 'KaguraDance')
export const totems = range(1, 3)
const dmg_ = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const skill_dmg_s = totems.map((i) =>
  equal(
    condNode,
    i.toString(),
    subscript(
      input.weapon.refinement,
      dmg_.map((d) => d * i)
    ),
    { path: 'skill_dmg_' }
  )
)
export const stellarconduct_dmg_s = totems.map((i) =>
  equal(
    condNode,
    i.toString(),
    subscript(
      input.weapon.refinement,
      dmg_.map((d) => d * i)
    ),
    { path: 'stellarconduct_dmg_' }
  )
)
export const ele_dmg_s = Object.fromEntries(
  allElementKeys.map((ele) => [
    ele,
    equal(condNode, '3', subscript(input.weapon.refinement, dmg_)),
  ])
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_: sum(...skill_dmg_s),
    stellarconduct_dmg_: sum(...stellarconduct_dmg_s),
    ...Object.fromEntries(
      allElementKeys.map((ele) => [`${ele}_dmg_`, ele_dmg_s[ele]])
    ),
  },
})
