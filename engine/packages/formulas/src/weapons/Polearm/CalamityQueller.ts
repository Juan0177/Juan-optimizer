import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  compareEq,
  constant,
  infoMut,
  input,
  lookup,
  prod,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { st, trans } from '../../names'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CalamityQueller' satisfies WeaponKey

const [, trm] = trans('weapon', key)

export const [condStackPath, condStack] = cond(key, 'stack')

const dmg_ = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const atk_ = [-1, 0.032, 0.04, 0.048, 0.056, 0.064]

export const dmg_Nodes = Object.fromEntries(
  allElementKeys.map((e) => [
    `${e}_dmg_`,
    subscript(input.weapon.refinement, dmg_),
  ])
)
export const atkInc = prod(
  compareEq(
    target.charKey,
    input.activeCharKey,
    infoMut(constant(1), { name: trm('active') }),
    infoMut(constant(2), { name: trm('inactive') })
  ),
  lookup(
    condStack,
    objKeyMap(range(1, 6), (i) => infoMut(constant(i), { name: st('stacks') })),
    0
  ),
  subscript(input.weapon.refinement, atk_)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    ...dmg_Nodes,
    atk_: atkInc,
  },
})
