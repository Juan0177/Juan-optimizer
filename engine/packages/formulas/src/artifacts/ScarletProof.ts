import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, equal, greaterEq, input } from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ScarletProof' satisfies ArtifactSetKey

export const set2_atk_ = greaterEq(input.artSet[key], 2, 0.18)

export const [cond4SsPath, cond4Ss] = cond(key, '4Ss')
export const set4_critRate_ = greaterEq(
  input.artSet[key],
  4,
  equal(cond4Ss, 'on', 0.16)
)
export const set4_stellarswirl_dmg_ = greaterEq(
  input.artSet[key],
  4,
  equal(cond4Ss, 'on', 0.4)
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2_atk_,
    critRate_: set4_critRate_,
    stellarswirl_dmg_: set4_stellarswirl_dmg_,
  },
})
