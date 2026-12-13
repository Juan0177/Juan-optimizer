import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allElementKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { targetEnlightened } from '../characters/enlightened'
import { cond, nonStackBuff } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

// 7.3 beta set (遥天奉翠华引, "Empyrean Sojourn" in the 7.4 beta); the key is provisional.
export const key = 'PreludeOfTheKingfisherCanopy' satisfies ArtifactSetKey

export const set2_enerRech_ = greaterEq(input.artSet[key], 2, percent(0.2))
export const set4_skill_dmg_ = greaterEq(input.artSet[key], 4, percent(0.25))
export const set4_burst_dmg_ = greaterEq(input.artSet[key], 4, percent(0.25))

// 4pc: the wearer's Skill or Burst hit gives nearby Enlightened members (the wearer too) +30% All
// Elemental DMG for 10 s, off the field too; the same set on two members does not stack
export const set4Duration = 10
export const [condSet4Path, condSet4] = cond(key, 'set4')
const set4TallyWrite = greaterEqStr(
  input.artSet[key],
  4,
  equalStr(condSet4, 'on', input.charKey)
)
const eleDmgKeys = allElementKeys.map((ele) => `${ele}_dmg_` as const)
const set4Ele = objKeyMap(eleDmgKeys, (path) =>
  nonStackBuff('kingfisher4', path, percent(0.3))
)
export const set4_ele_dmg_ = objKeyMap(eleDmgKeys, (path) =>
  infoMut(set4Ele[path][0], { path, isTeamBuff: true })
)
export const set4_ele_dmg_inactive = objKeyMap(
  eleDmgKeys,
  (path) => set4Ele[path][1]
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    enerRech_: set2_enerRech_,
    skill_dmg_: set4_skill_dmg_,
    burst_dmg_: set4_burst_dmg_,
  },
  teamBuff: {
    premod: objKeyMap(eleDmgKeys, (path) =>
      targetEnlightened(set4_ele_dmg_[path])
    ),
    nonStacking: {
      kingfisher4: set4TallyWrite,
    },
  },
})
