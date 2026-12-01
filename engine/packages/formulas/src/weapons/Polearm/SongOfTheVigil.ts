import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SongOfTheVigil' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condStellarPath, condStellar] = cond(key, 'stellar')
export const stellar_atk_ = equal(
  'on',
  condStellar,
  subscript(input.weapon.refinement, atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: stellar_atk_,
  },
})
