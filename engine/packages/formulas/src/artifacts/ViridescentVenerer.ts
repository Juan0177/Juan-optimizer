import { objKeyMap, objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  absorbableEle,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { condReadNode, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ViridescentVenerer' satisfies ArtifactSetKey

export const anemo_dmg_ = greaterEq(
  input.artSet.ViridescentVenerer,
  2,
  percent(0.15)
)
export const swirl_dmg_ = greaterEq(
  input.artSet.ViridescentVenerer,
  4,
  percent(0.6)
)
export const stellarswirl_dmg_ = greaterEq(
  input.artSet.ViridescentVenerer,
  4,
  percent(0.2)
)

export const condSwirlPaths = objKeyMap(absorbableEle, (e) => [
  key,
  `swirl${e}`,
])
export const condSwirls = objKeyMap(absorbableEle, (e) =>
  condReadNode(condSwirlPaths[e])
)
const set4TallyWrites = objKeyValMap(absorbableEle, (e) => [
  `vv4${e}`,
  greaterEqStr(input.artSet[key], 4, equalStr(condSwirls[e], e, input.charKey)),
])

export const condSwirlNodes = objKeyValMap(absorbableEle, (e) => [
  `${e}_enemyRes_`,
  nonStackBuff(`vv4${e}`, `${e}_enemyRes_`, percent(-0.4)),
])

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    anemo_dmg_,
    swirl_dmg_,
    stellarswirl_dmg_,
  },
  teamBuff: {
    premod: objMap(condSwirlNodes, (nodes) => nodes[0]), // First node is active node
    nonStacking: set4TallyWrites,
  },
})
