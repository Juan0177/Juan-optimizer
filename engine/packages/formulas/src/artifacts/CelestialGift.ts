import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allElementKeys,
} from '@genshin-optimizer/gi/consts'
import {
  active,
  type Data,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  inferInfoMut,
  input,
  mergeData,
  percent,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'CelestialGift' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet[key], 2, 0.2)

export const [condSet4Path, condSet4] = cond(key, 'set4')
const lightGuidanceWriteObj = objKeyValMap(
  allElementKeys,
  (ele) =>
    [
      `lightGuidance${ele}`,
      greaterEqStr(
        input.artSet[key],
        4,
        equalStr(
          condSet4,
          'on',
          equalStr(
            input.flags.isHexerei,
            1,
            equalStr(
              input.charEle,
              ele,
              equalStr(
                input.nonStacking[`mortalHymn${ele}`],
                undefined,
                input.charKey
              )
            )
          )
        )
      ),
    ] as const
)
export const lightGuidanceBuffObj = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_dmg_`,
  nonStackBuff(`lightGuidance${ele}`, `${ele}_dmg_`, percent(0.2)),
])

const mortalHymnWriteObj = objKeyValMap(
  allElementKeys,
  (ele) =>
    [
      `mortalHymn${ele}`,
      greaterEqStr(
        input.artSet[key],
        4,
        equalStr(
          condSet4,
          'on',
          equalStr(
            input.flags.isHexerei,
            1,
            greaterEqStr(
              tally.hexerei,
              2,
              greaterEqStr(
                sum(
                  equal(input.charEle, ele, 1),
                  equal(active.charEle, ele, 1)
                ),
                1,
                input.charKey
              )
            )
          )
        )
      ),
    ] as const
)
export const mortalHymnBuffObj = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_dmg_`,
  nonStackBuff(`mortalHymn${ele}`, `${ele}_dmg_`, percent(0.4)),
])

export const data: Data = dataObjForArtifactSheet(
  key,
  mergeData(
    [
      {
        premod: {
          enerRech_: set2,
        },
        teamBuff: {
          premod: objMap(lightGuidanceBuffObj, (buff) => buff[0]),
          nonStacking: {
            ...lightGuidanceWriteObj,
            ...mortalHymnWriteObj,
          },
        },
      },
      {
        teamBuff: {
          premod: objMap(mortalHymnBuffObj, (buff) => buff[0]),
        },
      },
    ].map((d) => inferInfoMut(d))
  )
)
