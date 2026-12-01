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

export const key = 'MasterKey' satisfies WeaponKey

const eleMasarr = [-1, 60, 75, 90, 105, 120]
const gleam_eleMasarr = [-1, 60, 75, 90, 105, 120]

export const [condAfterReactionPath, condAfterReaction] = cond(
  key,
  'afterReaction'
)

const eleMas = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, eleMasarr)
)
const gleam_eleMas = equal(
  input.weapon.key,
  key,
  greaterEq(
    tally.moonsign,
    2,
    subscript(input.weapon.refinement, gleam_eleMasarr)
  )
)
// (only after a reaction the wielder triggers: kqmsim masterkey.go)
export const totalEleMas = equal(
  condAfterReaction,
  'on',
  sum(eleMas, gleam_eleMas)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: totalEleMas,
  },
})
