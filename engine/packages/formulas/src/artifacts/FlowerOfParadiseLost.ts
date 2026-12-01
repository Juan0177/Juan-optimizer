import { range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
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

export const key = 'FlowerOfParadiseLost' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.FlowerOfParadiseLost, 2, 80)

export const base_bloom_dmg_ = greaterEq(
  input.artSet.FlowerOfParadiseLost,
  4,
  percent(0.4),
  { path: 'bloom_dmg_' }
)
export const base_hyperbloom_dmg_ = {
  ...base_bloom_dmg_,
  info: { path: 'hyperbloom_dmg_' },
}
export const base_burgeon_dmg_ = {
  ...base_bloom_dmg_,
  info: { path: 'burgeon_dmg_' },
}
export const base_lunarbloom_dmg_ = greaterEq(
  input.artSet.FlowerOfParadiseLost,
  4,
  percent(0.1),
  { path: 'lunarbloom_dmg_' }
)

export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksArr = range(1, 4)
export const stack_bloom_dmg_ = greaterEq(
  input.artSet.FlowerOfParadiseLost,
  4,
  lookup(
    condStacks,
    Object.fromEntries(
      stacksArr.map((stack) => [stack, prod(stack, percent(0.1))])
    ),
    naught,
    { path: 'bloom_dmg_' }
  )
)
export const stack_hyperbloom_dmg_ = {
  ...stack_bloom_dmg_,
  info: { path: 'hyperbloom_dmg_' },
}
export const stack_burgeon_dmg_ = {
  ...stack_bloom_dmg_,
  info: { path: 'burgeon_dmg_' },
}
export const stack_lunarbloom_dmg_ = greaterEq(
  input.artSet.FlowerOfParadiseLost,
  4,
  lookup(
    condStacks,
    Object.fromEntries(
      stacksArr.map((stack) => [stack, prod(stack, percent(0.025))])
    ),
    naught,
    { path: 'lunarbloom_dmg_' }
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    eleMas: set2,
    bloom_dmg_: sum(base_bloom_dmg_, stack_bloom_dmg_),
    hyperbloom_dmg_: sum(base_hyperbloom_dmg_, stack_hyperbloom_dmg_),
    burgeon_dmg_: sum(base_burgeon_dmg_, stack_burgeon_dmg_),
    lunarbloom_dmg_: sum(base_lunarbloom_dmg_, stack_lunarbloom_dmg_),
  },
})
