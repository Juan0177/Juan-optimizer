import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  input,
  one,
  percent,
  prod,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'DisasterAndRemorse' satisfies WeaponKey

const dmg_ = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const [condUnforgivablePath, condUnforgivable] = cond(
  key,
  'unforgivable'
)
export const unforgivable_normal_dmg_ = equal(
  'on',
  condUnforgivable,
  prod(
    sum(one, greaterEq(tally.hexerei, 2, percent(0.75))),
    subscript(input.weapon.refinement, dmg_, { unit: '%' })
  )
)
export const unforgivable_charged_dmg_ = { ...unforgivable_normal_dmg_ }

export const [condIrreparablePath, condIrreparaable] = cond(key, 'irreparable')
export const irreparable_skill_dmg_ = equal(
  condIrreparaable,
  'on',
  prod(
    sum(one, greaterEq(tally.hexerei, 2, percent(0.75))),
    subscript(input.weapon.refinement, dmg_, { unit: '%' })
  )
)
export const irreparable_burst_dmg_ = { ...irreparable_skill_dmg_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_: unforgivable_normal_dmg_,
    charged_dmg_: unforgivable_charged_dmg_,
    skill_dmg_: irreparable_skill_dmg_,
    burst_dmg_: irreparable_burst_dmg_,
  },
})
