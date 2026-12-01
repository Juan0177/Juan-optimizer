import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  equal,
  inferInfoMut,
  input,
  mergeData,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ForgedByTheGoldenMelody' satisfies WeaponKey

const atk_arr = [-1, 0.18, 0.225, 0.27, 0.315, 0.36]
const eleMasArr = [-1, 120, 150, 180, 210, 240]
const stellar_dmg_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const [condMovementPath, condMovement] = cond(key, 'movement')
export const [condContraPath, condContra] = cond(key, 'contra')
export const movement_atk_ = equal(
  condMovement,
  '1',
  subscript(input.weapon.refinement, atk_arr)
)
export const contra_atk_ = equal(
  condContra,
  '1',
  subscript(input.weapon.refinement, atk_arr)
)
export const movement_eleMas = equal(
  condMovement,
  '2',
  subscript(input.weapon.refinement, eleMasArr)
)
export const contra_eleMas = equal(
  condContra,
  '2',
  subscript(input.weapon.refinement, eleMasArr)
)
export const movement_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (key) => [
    `${key}_dmg_`,
    equal(
      condMovement,
      '3',
      subscript(input.weapon.refinement, stellar_dmg_arr)
    ),
  ]
)
export const contra_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (key) => [
    `${key}_dmg_`,
    equal(condContra, '3', subscript(input.weapon.refinement, stellar_dmg_arr)),
  ]
)

export const data = dataObjForWeaponSheet(
  key,
  mergeData([
    inferInfoMut({
      premod: {
        atk_: movement_atk_,
        eleMas: movement_eleMas,
        ...movement_stellar_dmg_obj,
      },
    }),
    inferInfoMut({
      premod: {
        atk_: contra_atk_,
        eleMas: contra_eleMas,
        ...contra_stellar_dmg_obj,
      },
    }),
  ])
)
