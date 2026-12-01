import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allStellarReactionKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  inferInfoMut,
  input,
  mergeData,
  percent,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'HeartOfTheFurnace' satisfies ArtifactSetKey

export const set2_atk_ = greaterEq(input.artSet[key], 2, percent(0.18))

export const [cond4StellarPath, cond4Stellar] = cond(key, '4Stellar')
export const set4Stellar_atk_ = greaterEq(
  input.artSet[key],
  4,
  equal(cond4Stellar, 'on', 0.12)
)
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(cond4Stellar, 'on', input.charKey)
)
export const set4_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_dmg_`,
    nonStackBuff('heartofthefurnace', `${k}_dmg_`, percent(0.5)),
  ]
)

export const data: Data = dataObjForArtifactSheet(
  key,
  mergeData([
    inferInfoMut({
      premod: {
        atk_: set2_atk_,
      },
      teamBuff: {
        premod: {
          ...objMap(set4_stellar_dmg_obj, (buffs) => buffs[0]),
        },
        nonStacking: {
          heartofthefurnace: set4TallyWrite,
        },
      },
    }),
    inferInfoMut({
      premod: {
        atk_: set4Stellar_atk_,
      },
    }),
  ])
)
