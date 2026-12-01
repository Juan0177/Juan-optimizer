import { range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'VermillionHereafter' satisfies ArtifactSetKey

export const set2 = greaterEq(
  input.artSet.VermillionHereafter,
  2,
  percent(0.18),
  {
    path: 'atk_',
  }
)
export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurstAtk_ = greaterEq(
  input.artSet.VermillionHereafter,
  4,
  equal(condAfterBurst, 'on', percent(0.08)),
  { path: 'atk_' }
)
export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksAtk_ = greaterEq(
  input.artSet.VermillionHereafter,
  4,
  equal(
    condAfterBurst,
    'on',
    lookup(
      condStacks,
      Object.fromEntries(
        range(1, 4).map((stacks) => [stacks, percent(0.1 * stacks)])
      ),
      naught
    ),
    { path: 'atk_' }
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: sum(set2, afterBurstAtk_, stacksAtk_),
  },
})
