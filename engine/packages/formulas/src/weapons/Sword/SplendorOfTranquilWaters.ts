import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SplendorOfTranquilWaters' satisfies WeaponKey

const skill_dmg_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const hp_arr = [-1, 0.14, 0.175, 0.21, 0.245, 0.28]

export const [condSelfHpChangePath, condSelfHpChange] = cond(
  key,
  'selfHpChange'
)
export const selfHpChangeArr = range(1, 3)
export const skill_dmg_ = lookup(
  condSelfHpChange,
  objKeyMap(selfHpChangeArr, (stack) =>
    prod(
      stack,
      subscript(input.weapon.refinement, skill_dmg_arr, { unit: '%' })
    )
  ),
  naught
)

export const [condTeamHpChangePath, condTeamHpChange] = cond(
  key,
  'teamHpChange'
)
export const teamHpChangeArr = range(1, 2)
export const hp_ = lookup(
  condTeamHpChange,
  objKeyMap(teamHpChangeArr, (stack) =>
    prod(stack, subscript(input.weapon.refinement, hp_arr, { unit: '%' }))
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
    skill_dmg_,
  },
})
