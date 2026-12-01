import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AmosBow' satisfies WeaponKey
const autoDmgInc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const arrowDmgInc = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]

export const [condPassivePath, condPassive] = cond(key, 'StrongWilled')
export const normal_dmg_ = subscript(input.weapon.refinement, autoDmgInc, {
  path: 'normal_dmg_',
})
export const charged_dmg_ = subscript(input.weapon.refinement, autoDmgInc, {
  path: 'charged_dmg_',
})

const dmgInc = subscript(input.weapon.refinement, arrowDmgInc)
export const normal_dmg_arrow_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 5), (i) => prod(dmgInc, i)),
  },
  naught,
  { path: 'normal_dmg_' }
)
export const charged_dmg_arrow_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 5), (i) => prod(dmgInc, i)),
  },
  naught,
  { path: 'charged_dmg_' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_: sum(normal_dmg_, normal_dmg_arrow_),
    charged_dmg_: sum(charged_dmg_, charged_dmg_arrow_),
  },
})
