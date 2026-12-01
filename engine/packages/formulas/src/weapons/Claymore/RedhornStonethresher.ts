import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'RedhornStonethresher' satisfies WeaponKey

const def_Src = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
const normal_dmg_Src = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
const charged_dmg_Src = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const def_ = subscript(input.weapon.refinement, def_Src)
export const normal_dmgInc = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, normal_dmg_Src, { unit: '%' }),
    input.premod.def
  )
)
export const charged_dmgInc = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, charged_dmg_Src, { unit: '%' }),
    input.premod.def
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      def_,
      normal_dmgInc,
      charged_dmgInc,
    },
  },
  {
    normal_dmgInc,
    charged_dmgInc,
  }
)
