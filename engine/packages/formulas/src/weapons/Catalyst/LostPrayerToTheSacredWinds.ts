import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'LostPrayerToTheSacredWinds' satisfies WeaponKey
const ele_dmg_s = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]

export const [condPassivePath, condPassive] = cond(key, 'BoundlessBlessing')

export const moveSPD_ = percent(0.1)
const eleDmgInc = subscript(input.weapon.refinement, ele_dmg_s, { unit: '%' })
export const eleDmgStacks = Object.fromEntries(
  allElementKeys.map((ele) => [
    ele,
    lookup(
      condPassive,
      {
        ...objKeyMap(range(1, 4), (i) => prod(eleDmgInc, i)),
      },
      naught
    ),
  ])
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    moveSPD_,
    ...Object.fromEntries(
      allElementKeys.map((ele) => [`${ele}_dmg_`, eleDmgStacks[ele]])
    ),
  },
})
