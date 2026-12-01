import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'VourukashasGlow' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.VourukashasGlow, 2, 0.2)

export const set4_skill_dmg_ = greaterEq(input.artSet.VourukashasGlow, 4, 0.1, {
  path: 'skill_dmg_',
})
export const set4_burst_dmg_ = greaterEq(input.artSet.VourukashasGlow, 4, 0.1, {
  path: 'burst_dmg_',
})

export const [condSet4Path, condSet4] = cond(key, 'set4')
export const stacksArr = range(1, 5)
export const set4_stacks_skill_dmg_ = greaterEq(
  input.artSet.VourukashasGlow,
  4,
  lookup(
    condSet4,
    objKeyMap(stacksArr, (stack) => constant(stack * 0.08)),
    naught
  ),
  { path: 'skill_dmg_' }
)
export const set4_stacks_burst_dmg_ = greaterEq(
  input.artSet.VourukashasGlow,
  4,
  lookup(
    condSet4,
    objKeyMap(stacksArr, (stack) => constant(stack * 0.08)),
    naught
  ),
  { path: 'burst_dmg_' }
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    hp_: set2,
    skill_dmg_: sum(set4_skill_dmg_, set4_stacks_skill_dmg_),
    burst_dmg_: sum(set4_burst_dmg_, set4_stacks_burst_dmg_),
  },
})
