import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  input,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SnareHook' satisfies WeaponKey

const eleMasarr = [-1, 60, 75, 90, 105, 120]
const gleam_eleMasarr = [-1, 60, 75, 90, 105, 120]

export const [condAfterReactionPath, condAfterReaction] = cond(
  key,
  'afterReaction'
)

const eleMas = equal(
  condAfterReaction,
  'on',
  subscript(input.weapon.refinement, eleMasarr)
)
const gleam_eleMas = equal(
  condAfterReaction,
  'on',
  greaterEq(
    tally.moonsign,
    2,
    subscript(input.weapon.refinement, gleam_eleMasarr)
  )
)
export const totalEleMas = sum(eleMas, gleam_eleMas)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: totalEleMas,
  },
})
