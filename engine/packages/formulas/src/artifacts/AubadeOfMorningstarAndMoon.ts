import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allLunarReactionKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  infoMut,
  input,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'AubadeOfMorningstarAndMoon' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet[key], 2, 80)

export const [condSet4Path, condSet4] = cond(key, 'set4')
const set4Cond = greaterEq(input.artSet[key], 4, equal(condSet4, 'on', 0.2))
export const set4CondObj = objKeyValMap(allLunarReactionKeys, (k) => [
  `${k}_dmg_`,
  infoMut({ ...set4Cond }, { path: `${k}_dmg_` }),
])
export const set4Gleam = greaterEq(
  input.artSet[key],
  4,
  equal(condSet4, 'on', greaterEq(tally.moonsign, 2, 0.4))
)
export const set4GleamObj = objKeyValMap(allLunarReactionKeys, (k) => [
  `${k}_dmg_`,
  infoMut({ ...set4Gleam }, { path: `${k}_dmg_` }),
])

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    eleMas: set2,
    ...objMap(set4CondObj, (_, k) => sum(set4CondObj[k], set4GleamObj[k])),
  },
})
