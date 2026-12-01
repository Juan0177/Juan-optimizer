import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SkywardBlade' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]
export const [condPassivePath, condPassive] = cond(key, 'SkyPiercingMight')
const atkSrc_ = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const moveSPD_ = equal('on', condPassive, percent(0.1))
export const atkSPD_ = equal('on', condPassive, percent(0.1))
export const dmg = equal(
  input.weapon.key,
  key,
  equal(
    'on',
    condPassive,
    customDmgNode(
      prod(
        subscript(input.weapon.refinement, atkSrc_, { unit: '%' }),
        input.total.atk
      ),
      'elemental',
      {
        hit: { ele: constant('physical') },
      }
    )
  )
)
const critRate_arr = data_gen.refinementBonus.critRate_
if (!critRate_arr)
  throw new Error(`data_gen.refinementBonus.critRate_ for ${key} was undefined`)
export const critRate_ = subscript(input.weapon.refinement, critRate_arr)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      critRate_,
      moveSPD_,
      atkSPD_,
    },
  },
  { dmg }
)
