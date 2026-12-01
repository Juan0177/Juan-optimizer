import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'KeyOfKhajNisut' satisfies WeaponKey

const selfEmSrc = [-1, 0.0012, 0.0015, 0.0018, 0.0021, 0.0024]
const teamEmSrc = [-1, 0.002, 0.0025, 0.003, 0.0035, 0.004]
export const stacksArr = range(1, 3)
const hp_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const hp_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, hp_arr, { unit: '%' })
)

export const [condAfterSkillStacksPath, condAfterSkillStacks] = cond(
  key,
  'afterSkill'
)
export const selfEleMas = equal(
  input.weapon.key,
  key,
  lookup(
    condAfterSkillStacks,
    Object.fromEntries(
      stacksArr.map((stack) => [
        stack,
        prod(
          stack,
          subscript(input.weapon.refinement, selfEmSrc, {
            unit: '%',
            fixed: 2,
          }),
          input.total.hp
        ),
      ])
    ),
    naught
  )
)

const nonstackWrite = equalStr(condAfterSkillStacks, '3', input.charKey)
export const [teamEleMas, teamEleMasInactive] = nonStackBuff(
  'key',
  'eleMas',
  prod(
    subscript(input.weapon.refinement, teamEmSrc, { unit: '%', fixed: 2 }),
    input.total.hp
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      hp_,
    },
    total: {
      eleMas: selfEleMas,
    },
    teamBuff: {
      total: {
        eleMas: teamEleMas,
      },
      nonStacking: {
        key: nonstackWrite,
      },
    },
  },
  {
    selfEleMas,
    teamEleMas,
  }
)
