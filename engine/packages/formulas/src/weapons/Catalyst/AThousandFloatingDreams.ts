import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AThousandFloatingDreams' satisfies WeaponKey

const self_eleMasArr = [-1, 32, 40, 48, 56, 64]
const self_eleDmg_arr = [-1, 0.1, 0.14, 0.18, 0.22, 0.26]
const team_eleMasArr = [-1, 40, 42, 44, 46, 48]

const numSameElement = lookup(
  input.charEle,
  Object.fromEntries(
    allElementKeys.map((ele) => [
      ele,
      infoMut(sum(tally[ele], -1), { asConst: true }), // Subtract wielder from count
    ])
  ),
  naught
)
const partySize = sum(...allElementKeys.map((ele) => tally[ele]))
export const self_eleMas = prod(
  numSameElement,
  subscript(input.weapon.refinement, self_eleMasArr)
)
export const self_eleDmg_ = Object.fromEntries(
  allElementKeys.map((ele) => [
    `${ele}_dmg_`,
    equal(
      input.charEle,
      ele,
      prod(
        infoMut(sum(partySize, -1, prod(numSameElement, -1)), {
          asConst: true,
        }),
        subscript(input.weapon.refinement, self_eleDmg_arr, { unit: '%' })
      )
    ),
  ])
)

export const team_eleMasDisp = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, team_eleMasArr),
  { path: 'eleMas', isTeamBuff: true }
)
// Apply to non-equipped character
const team_eleMas = unequal(input.charKey, target.charKey, team_eleMasDisp)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: self_eleMas,
    ...self_eleDmg_,
  },
  teamBuff: {
    premod: {
      eleMas: team_eleMas,
    },
  },
})
