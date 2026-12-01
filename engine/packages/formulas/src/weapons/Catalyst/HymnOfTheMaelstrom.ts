import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  infoMut,
  input,
  lookup,
  max,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HymnOfTheMaelstrom' satisfies WeaponKey

const heal_arr = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
const hp_arr = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
const atk_arr = [-1, 0.004, 0.005, 0.006, 0.007, 0.008]
const maxAtk_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const stacksArr = range(1, 3)

export const heal_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, heal_arr)
)

export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const [condFrozenSwirlPath, condFrozenSwirl] = cond(key, 'frozenSwirl')
const stacks = lookup(
  condStacks,
  objKeyMap(stacksArr, (s) => constant(s)),
  naught
)
export const hp_base = prod(
  stacks,
  subscript(input.weapon.refinement, hp_arr, { unit: '%' })
)
export const atk_baseDisp = prod(
  stacks,
  min(
    max(
      prod(
        subscript(input.weapon.refinement, atk_arr, { unit: '%' }),
        sum(input.premod.hp, -40000),
        1 / 1000
      ),
      0
    ),
    subscript(input.weapon.refinement, maxAtk_arr, { unit: '%' })
  )
)
const atk_base = equal(input.activeCharKey, target.charKey, atk_baseDisp)
export const hp_more = infoMut(
  equal(condFrozenSwirl, 'on', prod(percent(0.75), hp_base)),
  { path: 'hp_' }
)
export const atk_moreDisp = infoMut(
  equal(condFrozenSwirl, 'on', prod(percent(0.75), atk_baseDisp)),
  { path: 'atk_', isTeamBuff: true }
)
const atk_more = equal(input.activeCharKey, target.charKey, atk_moreDisp)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    heal_,
    hp_: sum(hp_base, hp_more),
  },
  teamBuff: {
    premod: {
      atk_: sum(atk_base, atk_more),
    },
  },
})
