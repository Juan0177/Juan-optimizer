import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allLunarReactionKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
  tally,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'SilkenMoonsSerenade' satisfies ArtifactSetKey

export const set2_enerRech_ = greaterEq(
  input.artSet.SilkenMoonsSerenade,
  2,
  percent(0.2)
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
export const [set4_eleMas, set4_eleMasInactive] = nonStackBuff(
  'gleamingmoondevotion',
  'eleMas',
  threshold(tally.moonsign, 2, 120, greaterEq(tally.moonsign, 1, 60))
)
export const lunar_dmg_obj = objKeyValMap(allLunarReactionKeys, (k) => [
  `${k}_dmg_`,
  nonStackBuff('gleamingmoondevotion', `${k}_dmg_`, percent(0.1)),
])

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    enerRech_: set2_enerRech_,
  },
  teamBuff: {
    premod: {
      eleMas: set4_eleMas,
      ...objMap(lunar_dmg_obj, (buffs) => buffs[0]),
    },
    nonStacking: {
      gleamingmoondevotion: set4TallyWrite,
    },
  },
})
