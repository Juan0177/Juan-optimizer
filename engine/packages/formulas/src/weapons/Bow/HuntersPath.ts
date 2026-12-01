import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HuntersPath' satisfies WeaponKey

const allEle_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const allEle_dmg_ = Object.fromEntries(
  allElementKeys.map((ele) => [
    `${ele}_dmg_`,
    subscript(input.weapon.refinement, allEle_dmg_arr, { unit: '%' }),
  ])
)

const charged_dmgIncArr = [-1, 1.6, 2, 2.4, 2.8, 3.2]
export const [condPassivePath, condPassive] = cond(key, 'passive')
export const charged_dmgInc = equal(
  condPassive,
  'on',
  prod(
    subscript(input.weapon.refinement, charged_dmgIncArr, { unit: '%' }),
    input.total.eleMas
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    ...allEle_dmg_,
    charged_dmgInc,
  },
})
