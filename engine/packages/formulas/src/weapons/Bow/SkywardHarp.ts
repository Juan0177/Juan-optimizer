import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SkywardHarp' satisfies WeaponKey

const critd_s = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const dmgPerc = percent(1.25)
export const critDMG_ = subscript(input.weapon.refinement, critd_s)
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(prod(dmgPerc, input.total.atk), 'elemental', {
    hit: { ele: constant('physical') },
  })
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      critDMG_,
    },
  },
  {
    dmg,
  }
)
