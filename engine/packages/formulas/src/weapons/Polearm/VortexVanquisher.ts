import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'VortexVanquisher' satisfies WeaponKey
const shieldSrc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atkSrc = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]

export const [condPassivePath, condPassive] = cond(key, 'GoldenMajesty')
export const shield_ = subscript(input.weapon.refinement, shieldSrc)

export const [condWithShieldPath, condWithShield] = cond(key, 'WithShield')

const atkInc = subscript(input.weapon.refinement, atkSrc)
export const atkStacks = prod(
  sum(1, equal(condWithShield, 'protected', 1)),
  lookup(
    condPassive,
    Object.fromEntries(range(1, 5).map((i) => [i, prod(atkInc, i)])),
    naught
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    shield_,
    atk_: atkStacks,
  },
})
