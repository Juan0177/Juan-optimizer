import { objKeyMap } from '@genshin-optimizer/common/util'
import { allTravelerKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  lookup,
  naught,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SwordOfDescension' satisfies WeaponKey

// Check equipped character is Traveler
export const atk = lookup(
  input.charKey,
  objKeyMap(allTravelerKeys, (_) => constant(66)),
  naught
)
export const dmg_ = equal(
  input.weapon.key,
  key,
  customDmgNode(prod(percent(2), input.total.atk), 'elemental', {
    hit: { ele: constant('physical') },
  })
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      atk,
    },
  },
  {
    dmg_,
  }
)
