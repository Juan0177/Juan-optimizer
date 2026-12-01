import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { customShieldNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheBell' satisfies WeaponKey

const shieldSrc = [-1, 0.2, 0.23, 0.26, 0.29, 0.32]
const allDmgSrc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const [condPassivePath, condPassive] = cond(key, 'RebelliousGuardian')
export const shield = equal(
  input.weapon.key,
  key,
  equal(
    condPassive,
    'on',
    customShieldNode(
      prod(
        subscript(input.weapon.refinement, shieldSrc, { unit: '%' }),
        input.total.hp
      )
    )
  )
)
export const [condWithShieldPath, condWithShield] = cond(key, 'WithShield')
export const all_dmg_ = equal(
  condWithShield,
  'protected',
  subscript(input.weapon.refinement, allDmgSrc, { unit: '%' })
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      all_dmg_,
    },
  },
  {
    shield,
  }
)
