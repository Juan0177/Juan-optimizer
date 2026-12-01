import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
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

export const key = 'EchoesOfAnOffering' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.EchoesOfAnOffering, 2, percent(0.18))
export const [condModePath, condMode] = cond(key, 'mode')
export const triggerArr = range(0.3, 0.5, 0.025)
export const normal_dmgInc = greaterEq(
  input.artSet.EchoesOfAnOffering,
  4,
  prod(
    lookup(
      condMode,
      {
        on: percent(0.7),
        avg: percent(0.7 * 0.50204),
        ...objKeyMap(triggerArr, (chance) => percent(0.7 * chance)),
      },
      naught
    ),
    input.total.atk
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    normal_dmgInc,
  },
})
