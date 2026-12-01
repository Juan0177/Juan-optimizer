import {
  type ArtifactSetKey,
  allElementKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'TinyMiracle' satisfies ArtifactSetKey
export const [condElePath, condEle] = cond(key, 'element')

export const set2Nodes = Object.fromEntries(
  allElementKeys.map((ele) => [
    ele,
    greaterEq(input.artSet.TinyMiracle, 2, percent(0.2), {
      path: `${ele}_res_`,
    }),
  ])
)

export const set4Nodes = Object.fromEntries(
  allElementKeys.map((ele) => [
    ele,
    greaterEq(input.artSet.TinyMiracle, 4, equal(condEle, ele, percent(0.3)), {
      path: `${ele}_res_`,
    }),
  ])
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: Object.fromEntries(
    allElementKeys.map((ele) => [
      `${ele}_res_`,
      sum(set2Nodes[ele], set4Nodes[ele]),
    ])
  ),
})
