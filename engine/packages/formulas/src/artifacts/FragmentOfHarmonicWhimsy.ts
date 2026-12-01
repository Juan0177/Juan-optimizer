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
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'FragmentOfHarmonicWhimsy' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.FragmentOfHarmonicWhimsy, 2, 0.18)

export const set4Arr = range(1, 3)
export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const set4 = greaterEq(
  input.artSet.FragmentOfHarmonicWhimsy,
  4,
  prod(
    percent(0.18),
    lookup(
      condStacks,
      objKeyMap(set4Arr, (stacks) => constant(stacks)),
      naught
    )
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    all_dmg_: set4,
  },
})
