import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  infoMut,
  input,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'NightweaversLookingGlass' satisfies WeaponKey

const prayerEleMasArr = [-1, 60, 75, 90, 105, 120]
const verseEleMasArr = [-1, 60, 75, 90, 105, 120]
const bloom_dmg_arr = [-1, 1.2, 1.5, 1.8, 2.1, 2.4]
const hb_burgeon_dmg_arr = [-1, 0.8, 1, 1.2, 1.4, 1.6]
const lb_dmg_arr = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]

export const [condAfterHydroOrDendroPath, condAfterHydroOrDendro] = cond(
  key,
  'afterHydroOrDendro'
)
export const prayerEleMas = infoMut(
  equal(
    condAfterHydroOrDendro,
    'on',
    subscript(input.weapon.refinement, prayerEleMasArr)
  ),
  { path: 'eleMas' }
)

export const [condAfterLunarBloomPath, condAfterLunarBloom] = cond(
  key,
  'afterLunarBloom'
)
export const verseEleMas = infoMut(
  equal(
    condAfterLunarBloom,
    'on',
    subscript(input.weapon.refinement, verseEleMasArr)
  ),
  { path: 'eleMas' }
)

const nonstackWrite = equalStr(
  condAfterHydroOrDendro,
  'on',
  equalStr(condAfterLunarBloom, 'on', input.charKey)
)
export const [both_bloom_dmg_, both_bloom_dmg_inactive] = nonStackBuff(
  'nightweaver',
  'bloom_dmg_',
  subscript(input.weapon.refinement, bloom_dmg_arr, { unit: '%' })
)
export const [both_hyperbloom_dmg_, both_hyperbloom_dmg_inactive] =
  nonStackBuff(
    'nightweaver',
    'hyperbloom_dmg_',
    subscript(input.weapon.refinement, hb_burgeon_dmg_arr, { unit: '%' })
  )
export const [both_burgeon_dmg_, both_burgeon_dmg_inactive] = nonStackBuff(
  'nightweaver',
  'burgeon_dmg_',
  subscript(input.weapon.refinement, hb_burgeon_dmg_arr, { unit: '%' })
)
export const [both_lunarbloom_dmg_, both_lunarbloom_dmg_inactive] =
  nonStackBuff(
    'nightweaver',
    'lunarbloom_dmg_',
    subscript(input.weapon.refinement, lb_dmg_arr, { unit: '%' })
  )

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: sum(prayerEleMas, verseEleMas),
  },
  teamBuff: {
    nonStacking: {
      nightweaver: nonstackWrite,
    },
    premod: {
      bloom_dmg_: both_bloom_dmg_,
      hyperbloom_dmg_: both_hyperbloom_dmg_,
      burgeon_dmg_: both_burgeon_dmg_,
      lunarbloom_dmg_: both_lunarbloom_dmg_,
    },
  },
})
