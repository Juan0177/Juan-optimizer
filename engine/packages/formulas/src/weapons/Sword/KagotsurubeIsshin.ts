import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { constant, equal, input, percent, prod } from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'KagotsurubeIsshin' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const atk_ = equal(condPassive, 'on', percent(0.15)) // No refinement data
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(prod(percent(1.8), input.total.atk), 'elemental', {
    hit: { ele: constant('physical') },
  })
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      atk_,
    },
  },
  {
    dmg,
  }
)
