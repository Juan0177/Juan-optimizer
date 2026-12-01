import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'GoldenTroupe' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.GoldenTroupe, 2, 0.2, {
  path: 'skill_dmg_',
})

export const set4 = greaterEq(input.artSet.GoldenTroupe, 4, 0.25, {
  path: 'skill_dmg_',
})
export const [condSet4Path, condSet4] = cond(key, 'set4')
export const set4Cond = greaterEq(
  input.artSet.GoldenTroupe,
  4,
  equal(condSet4, 'on', 0.25, { path: 'skill_dmg_' })
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    skill_dmg_: sum(set2, set4, set4Cond),
  },
})
