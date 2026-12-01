import { objKeyMap, objKeyValMap } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  input,
  subscript,
  target,
  unequal,
  unequalStr,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HakushinRing' satisfies WeaponKey

export const nonElectroEle = allElementKeys.filter((key) => key !== 'electro')

const refinementEleBonusSrc = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]

export const [condPassivePath, condPassive] = cond(key, 'SakuraSaiguu')
const eleDmg = subscript(input.weapon.refinement, refinementEleBonusSrc)
const nonstackWrites = objKeyValMap(allElementKeys, (key) => [
  `hakushin${key}`,
  key === 'electro'
    ? unequalStr(condPassive, undefined, input.charKey)
    : equalStr(condPassive, key, input.charKey),
])
export const nonElectro_dmg_disp = objKeyMap(nonElectroEle, (key) =>
  nonStackBuff(`hakushin${key}`, `${key}_dmg_`, equal(key, condPassive, eleDmg))
)
const nonElectro_dmg_ = objKeyValMap(nonElectroEle, (key) => [
  `${key}_dmg_`,
  equal(key, target.charEle, nonElectro_dmg_disp[key][0]), // 1st node is active
])

export const [electro_dmg_disp, electro_dmg_dispInactive] = nonStackBuff(
  'hakushinelectro',
  'electro_dmg_',
  unequal(condPassive, undefined, eleDmg)
)
const electro_dmg_ = equal('electro', target.charEle, electro_dmg_disp)

export const data = dataObjForWeaponSheet(key, {
  teamBuff: {
    premod: {
      electro_dmg_,
      ...nonElectro_dmg_,
    },
    nonStacking: nonstackWrites,
  },
})
