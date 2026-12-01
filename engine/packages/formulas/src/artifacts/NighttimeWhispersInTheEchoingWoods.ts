import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'NighttimeWhispersInTheEchoingWoods' satisfies ArtifactSetKey

export const set2 = greaterEq(
  input.artSet.NighttimeWhispersInTheEchoingWoods,
  2,
  0.18
)

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_geo_dmg_ = greaterEq(
  input.artSet.NighttimeWhispersInTheEchoingWoods,
  4,
  equal(condAfterSkill, 'on', 0.2, { path: 'geo_dmg_' })
)

export const [condCrystallizePath, condCrystallize] = cond(key, 'crystallize')
export const crystallize_geo_dmg_ = greaterEq(
  input.artSet.NighttimeWhispersInTheEchoingWoods,
  4,
  equal(
    condAfterSkill,
    'on',
    equal(condCrystallize, 'on', 0.2 * 1.5, { path: 'geo_dmg_' })
  )
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    geo_dmg_: sum(afterSkill_geo_dmg_, crystallize_geo_dmg_),
  },
})
