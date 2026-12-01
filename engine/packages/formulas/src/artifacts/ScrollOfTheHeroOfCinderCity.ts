import { objKeyMap, objKeyValMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allElementKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { condReadNode, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'ScrollOfTheHeroOfCinderCity' satisfies ArtifactSetKey

// Have a checkbox for each elemental reaction
export const condReactPaths = objKeyMap(allElementKeys, (ele) => [
  key,
  `react_${ele}`,
])
export const condReacts = objKeyMap(allElementKeys, (ele) =>
  condReadNode(condReactPaths[ele])
)
export const reactNodeOnCount = sum(
  ...allElementKeys.map((ele) => equal(condReacts[ele], ele, 1))
)

// If one of following is true, the element is buffed
export const isReactEleBuffed = objKeyMap(allElementKeys, (ele) =>
  greaterEq(
    sum(
      // buffing self elemental damage; check if any reactions are enabled
      equal(input.charEle, ele, greaterEq(reactNodeOnCount, 1, 1)),
      // buffing other elemental damage; check if that conditional is enabled
      equal(condReacts[ele], ele, 1)
    ),
    1,
    1
  )
)

const set4BaseTallyWrites = objKeyValMap(allElementKeys, (ele) => [
  `scroll4base${ele}`,
  greaterEqStr(
    input.artSet[key],
    4,
    greaterEqStr(isReactEleBuffed[ele], 1, input.charKey)
  ),
])

export const condReactBuffs = objKeyMap(allElementKeys, (ele) =>
  nonStackBuff(`scroll4base${ele}`, `${ele}_dmg_`, percent(0.12))
)

export const condNightsoulPaths = objKeyMap(allElementKeys, (ele) => [
  key,
  `nightsoul_${ele}`,
])
export const condNightsouls = objKeyMap(allElementKeys, (ele) =>
  condReadNode(condNightsoulPaths[ele])
)
export const reactAndNightsoulOnCount = sum(
  ...allElementKeys.map((ele) => equal(condNightsouls[ele], ele, 1))
)

// If one of following is true, the element is buffed
export const isNsEleBuffed = objKeyMap(allElementKeys, (ele) =>
  greaterEq(
    sum(
      // buffing self elemental damage; check if any reactions are enabled
      equal(input.charEle, ele, greaterEq(reactAndNightsoulOnCount, 1, 1)),
      // buffing other elemental damage; check if that conditional is enabled
      equal(condNightsouls[ele], ele, 1)
    ),
    1,
    1
  )
)

const set4NsTallyWrites = objKeyValMap(allElementKeys, (ele) => [
  `scroll4ns${ele}`,
  greaterEqStr(
    input.artSet[key],
    4,
    equalStr(isNsEleBuffed[ele], 1, input.charKey)
  ),
])

export const condNightsoulBuffs = objKeyMap(allElementKeys, (ele) =>
  nonStackBuff(`scroll4ns${ele}`, `${ele}_dmg_`, percent(0.28))
)

const totalBuffs = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_dmg_`,
  sum(condReactBuffs[ele][0], condNightsoulBuffs[ele][0]),
])

export const data: Data = dataObjForArtifactSheet(key, {
  teamBuff: {
    premod: {
      ...totalBuffs,
    },
    nonStacking: {
      ...set4BaseTallyWrites,
      ...set4NsTallyWrites,
    },
  },
})
