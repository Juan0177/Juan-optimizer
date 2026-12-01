import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BloodsoakedRuins' satisfies WeaponKey
const lunarcharged_dmg_arr = [-1, 0.36, 0.48, 0.6, 0.72, 0.84]
const critDMG_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const lunarcharged_dmg_ = equal(
  condAfterBurst,
  'on',
  subscript(input.weapon.refinement, lunarcharged_dmg_arr, { unit: '%' })
)

export const [condAfterLcPath, condAfterLc] = cond(key, 'afterLc')
export const critDMG_ = equal(
  condAfterLc,
  'on',
  subscript(input.weapon.refinement, critDMG_arr, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    lunarcharged_dmg_,
    critDMG_,
  },
})
