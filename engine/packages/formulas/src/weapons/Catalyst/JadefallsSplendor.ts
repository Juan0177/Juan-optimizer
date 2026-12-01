import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, min, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'JadefallsSplendor' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'condPassive')
const ele_dmg_arr = [-1, 0.003, 0.005, 0.007, 0.009, 0.011]
const maxEle_dmg_arr = [-1, 0.12, 0.2, 0.28, 0.36, 0.44]
const ele_dmg_ = equal(
  input.weapon.key,
  key,
  equal(
    condPassive,
    'on',
    min(
      subscript(input.weapon.refinement, maxEle_dmg_arr, { unit: '%' }),
      prod(
        subscript(input.weapon.refinement, ele_dmg_arr, { unit: '%' }),
        input.total.hp,
        1 / 1000
      )
    )
  )
)
export const ele_dmg_nodes = Object.fromEntries(
  allElementKeys.map((ele) => [
    `${ele}_dmg_`,
    equal(ele, input.charEle, ele_dmg_),
  ])
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      ...ele_dmg_nodes,
    },
  },
  {
    ...ele_dmg_nodes,
  }
)
