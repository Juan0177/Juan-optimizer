import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allLunarReactionKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'NightOfTheSkysUnveiling' satisfies ArtifactSetKey

export const set2_eleMas = greaterEq(
  input.artSet.NightOfTheSkysUnveiling,
  2,
  80
)

export const [cond4GleamingMoonPath, cond4GleamingMoon] = cond(
  key,
  '4GleamingMoon'
)
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(cond4GleamingMoon, 'on', input.charKey)
)
export const set4_critRate_ = greaterEq(
  input.artSet.NightOfTheSkysUnveiling,
  4,
  equal(
    cond4GleamingMoon,
    'on',
    threshold(
      input.tally.moonsign,
      2,
      percent(0.3),
      greaterEq(input.tally.moonsign, 1, percent(0.15))
    )
  )
)
export const lunar_dmg_obj = objKeyValMap(allLunarReactionKeys, (k) => [
  `${k}_dmg_`,
  nonStackBuff('gleamingmoonintent', `${k}_dmg_`, percent(0.1)),
])

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    eleMas: set2_eleMas,
    critRate_: set4_critRate_,
  },
  teamBuff: {
    premod: objMap(lunar_dmg_obj, (buffs) => buffs[0]),
    nonStacking: {
      gleamingmoonintent: set4TallyWrite,
    },
  },
})
