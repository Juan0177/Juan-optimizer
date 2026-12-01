import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheWidsith' satisfies WeaponKey

const refinementAtkVals = [-1, 0.6, 0.75, 0.9, 1.05, 1.2]
const refinementEleDmgVals = [-1, 0.48, 0.6, 0.72, 0.84, 0.96]
const refinementEleMasVals = [-1, 240, 300, 360, 420, 480]

export const [condPassivePath, condPassive] = cond(key, 'Debut')
/** A theme's bonus: in full when it is the song played, a third for `avg` (one of three at random) */
const theme = (song: string, values: number[]) =>
  prod(
    lookup(condPassive, { [song]: constant(1), avg: constant(1 / 3) }, naught),
    subscript(input.weapon.refinement, values)
  )
export const atk_ = theme('recitative', refinementAtkVals)
export const eleBonus_ = Object.fromEntries(
  allElementKeys.map((ele) => [ele, theme('aria', refinementEleDmgVals)])
)
export const eleMas = theme('interlude', refinementEleMasVals)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    ...Object.fromEntries(
      allElementKeys.map((ele) => [`${ele}_dmg_`, eleBonus_[ele]])
    ),
    eleMas,
  },
})
