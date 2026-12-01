import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  infoMut,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

// 7.2 beta weapon
export const key = 'StarsealedEdict' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const critDMG_arr = data_gen.refinementBonus.critDMG_
if (!critDMG_arr)
  throw new Error(`data_gen.refinementBonus.critDMG_ for ${key} was undefined`)
const eleMas_arr = [-1, 48, 60, 72, 84, 96]
const stack_eleMas_arr = [-1, 24, 30, 36, 42, 48]
const stack_stellarconduct_critDMG_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const critDMG_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, critDMG_arr)
)

// "Crystal Compounding": 20s after using an Elemental Skill
export const [condCompoundingPath, condCompounding] = cond(
  key,
  'crystalCompounding'
)
export const compounding_eleMas = infoMut(
  equal(condCompounding, 'on', subscript(input.weapon.refinement, eleMas_arr)),
  { path: 'eleMas' }
)

// "Law of Combustion": a stack whenever a nearby party member triggers an Elemental Reaction during
// Crystal Compounding (max 3, they end with it)
export const [condStacksPath, condStacks] = cond(key, 'lawOfCombustion')
export const stacksArr = range(1, 3)
export const stacks_eleMas = equal(
  condCompounding,
  'on',
  lookup(
    condStacks,
    objKeyMap(stacksArr, (stack) =>
      prod(stack, subscript(input.weapon.refinement, stack_eleMas_arr))
    ),
    naught
  )
)
// In Radiance: Stellar-Conduct (the wielder's state, set on their character sheet) each stack also
// raises the wielder's Stellar-Conduct CRIT DMG
export const stacks_stellarconduct_critDMG_ = equal(
  condCompounding,
  'on',
  equal(
    input.flags.radiance,
    'sc',
    lookup(
      condStacks,
      objKeyMap(stacksArr, (stack) =>
        prod(
          stack,
          subscript(input.weapon.refinement, stack_stellarconduct_critDMG_arr, {
            unit: '%',
          })
        )
      ),
      naught
    )
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critDMG_,
    eleMas: sum(compounding_eleMas, stacks_eleMas),
    stellarconduct_critDMG_: stacks_stellarconduct_critDMG_,
  },
})
