import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

// 7.3 beta set (遥天奉翠华引); the English name is a provisional translation.
export const key = 'PreludeOfTheKingfisherCanopy' satisfies ArtifactSetKey

export const set2_enerRech_ = greaterEq(input.artSet[key], 2, percent(0.2))
// 4pc as revealed so far: Elemental Skill and Burst DMG +25% ("more effects will be revealed in
// later versions"; the dump's other two parameters, 0.3 and 10, are not described yet).
export const set4_skill_dmg_ = greaterEq(input.artSet[key], 4, percent(0.25))
export const set4_burst_dmg_ = greaterEq(input.artSet[key], 4, percent(0.25))

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    enerRech_: set2_enerRech_,
    skill_dmg_: set4_skill_dmg_,
    burst_dmg_: set4_burst_dmg_,
  },
})
