import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'QuantumCatalyst' satisfies WeaponKey

const enerRech_arr = [-1, 0.18, 0.225, 0.27, 0.315, 0.36]
const normCharged_dmgIncArr = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
const eleMas_arr = [-1, 10, 12, 14, 16, 18]
export const eleMas_stacks = range(1, 5)

export const [condStacksPath, condStacks] = cond(key, 'stacks')

export const enerRech_ = subscript(input.weapon.refinement, enerRech_arr)
export const normal_dmgInc = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, normCharged_dmgIncArr, { unit: '%' }),
    input.total.eleMas
  )
)
export const charged_dmgInc = { ...normal_dmgInc }
export const eleMas = lookup(
  condStacks,
  objKeyMap(eleMas_stacks, (stack) =>
    prod(subscript(input.weapon.refinement, eleMas_arr), stack)
  ),
  naught
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      enerRech_,
      normal_dmgInc,
      charged_dmgInc,
      eleMas,
    },
  },
  {
    normal_dmgInc,
    charged_dmgInc,
  }
)
