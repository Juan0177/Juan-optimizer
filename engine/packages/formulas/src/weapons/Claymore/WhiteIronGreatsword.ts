import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customHealNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WhiteIronGreatsword' satisfies WeaponKey

const hpRegen = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const [condPath, condNode] = cond(key, 'CullTheWeak')
export const heal = infoMut(
  equal(
    input.weapon.key,
    key,
    equal(
      condNode,
      'on',
      customHealNode(
        prod(
          subscript(input.weapon.refinement, hpRegen, { unit: '%' }),
          input.total.hp
        )
      )
    )
  ),
  { variant: 'heal' }
)

export const data = dataObjForWeaponSheet(key, undefined, { heal })
