import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CinnabarSpindle' satisfies WeaponKey

const eleDmgIncSrc = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const [condPassivePath, condPassive] = cond(key, 'SpotlessHeart')
export const skill_dmgInc = equal(
  input.weapon.key,
  key,
  equal(
    'on',
    condPassive,
    prod(
      subscript(input.weapon.refinement, eleDmgIncSrc, { unit: '%' }),
      input.premod.def
    )
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      skill_dmgInc,
    },
  },
  {
    skill_dmgInc,
  }
)
