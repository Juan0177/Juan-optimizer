import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'LongNightsOath' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.LongNightsOath, 2, 0.25, {
  path: 'plunging_dmg_',
})

export const set4Arr = range(1, 5)
export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const set4 = greaterEq(
  input.artSet.LongNightsOath,
  4,
  prod(
    percent(0.15),
    lookup(
      condStacks,
      objKeyMap(set4Arr, (stacks) => constant(stacks)),
      naught
    )
  ),
  { path: 'plunging_dmg_' }
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    plunging_dmg_: sum(set2, set4),
  },
})
