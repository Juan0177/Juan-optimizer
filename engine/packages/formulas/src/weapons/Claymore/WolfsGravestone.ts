import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WolfsGravestone' satisfies WeaponKey

const atk_Src = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atkTeam_Src = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const [condPassivePath, condPassive] = cond(key, 'WolfishTracker')
export const atk_ = subscript(input.weapon.refinement, atk_Src)
/**
 * Besides 'on', its share of a fight in steps of 5% ('5' … '95'): Team optimize and KQM set it from
 * the enemy's HP (it applies under 30% HP), as an expected value of the bonus
 */
const uptimeStates = Array.from({ length: 19 }, (_, i) => `${(i + 1) * 5}`)
const uptime = lookup(
  condPassive,
  {
    on: constant(1),
    ...Object.fromEntries(
      uptimeStates.map((state) => [state, constant(Number(state) / 100)])
    ),
  },
  0
)
const nonstackWrite = lookup(
  condPassive,
  Object.fromEntries(
    ['on', ...uptimeStates].map((state) => [state, input.charKey])
  ),
  undefined
)
export const [atkTeam_, atkTeam_inactive] = nonStackBuff(
  'wolf',
  'atk_',
  prod(subscript(input.weapon.refinement, atkTeam_Src), uptime)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: atk_,
  },
  teamBuff: {
    premod: {
      atk_: atkTeam_,
    },
    nonStacking: {
      wolf: nonstackWrite,
    },
  },
})
