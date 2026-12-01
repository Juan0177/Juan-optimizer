import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  type Data,
  greaterEq,
  input,
  lookup,
  naught,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'SongOfDaysPast' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.SongOfDaysPast, 2, 0.15)

export const healingArr = range(1000, 15000, 1000)
export const [condHealingPath, condHealing] = cond(key, 'healing')
const healing_dmgInc = greaterEq(
  input.artSet.SongOfDaysPast,
  4,
  lookup(
    condHealing,
    objKeyMap(healingArr, (healAmt) => constant(healAmt * 0.08)),
    naught
  )
)
export const normal_dmgInc = { ...healing_dmgInc }
export const charged_dmgInc = { ...healing_dmgInc }
export const plunging_dmgInc = { ...healing_dmgInc }
export const skill_dmgInc = { ...healing_dmgInc }
export const burst_dmgInc = { ...healing_dmgInc }

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    heal_: set2,
  },
  teamBuff: {
    premod: {
      normal_dmgInc,
      charged_dmgInc,
      plunging_dmgInc,
      skill_dmgInc,
      burst_dmgInc,
    },
  },
})
