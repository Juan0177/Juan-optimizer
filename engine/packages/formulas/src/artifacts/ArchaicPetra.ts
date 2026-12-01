import { objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  absorbableEle,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  greaterEqStr,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ArchaicPetra' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.ArchaicPetra, 2, percent(0.15))
export const [condPath, condNode] = cond(key, 'element')
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  // Only allow one element at all to be buffed
  greaterEqStr(
    sum(...absorbableEle.map((ele) => equal(condNode, ele, 1))),
    1,
    input.charKey
  )
)
export const set4Nodes = Object.fromEntries(
  absorbableEle.map((e) => [
    `${e}_dmg_`,
    nonStackBuff('ap4', `${e}_dmg_`, equal(condNode, e, percent(0.35))),
  ])
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    geo_dmg_: set2,
  },
  teamBuff: {
    premod: objMap(set4Nodes, (nodes) => nodes[0]), // First node is active node
    nonStacking: {
      ap4: set4TallyWrite,
    },
  },
})
