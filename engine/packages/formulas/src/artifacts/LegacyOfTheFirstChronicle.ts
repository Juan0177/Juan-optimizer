import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allStellarReactionKeys,
} from '@genshin-optimizer/gi/consts'
import {
  type Data,
  equal,
  greaterEq,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

// 7.3 beta set (肇史之遗), officially "Epochal Advent" (the key keeps the provisional name).
export const key = 'LegacyOfTheFirstChronicle' satisfies ArtifactSetKey

export const set2_atk_ = greaterEq(input.artSet[key], 2, percent(0.18))

// 4pc: while holding a Starspark (Undying Radiance), CRIT Rate of Cryo DMG +20%, and +20% more when
// that Cryo DMG is Stellar Glimmer (Stellar-Conduct / Stellar Swirl) reaction DMG. Works off-field:
// confirmed in game (2026-11-14), although the 7.2.51 beta text dropped the line saying so.
export const [condRadiancePath, condRadiance] = cond(key, 'undyingRadiance')
export const set4_cryo_critRate_ = greaterEq(
  input.artSet[key],
  4,
  equal(condRadiance, 'on', percent(0.2))
)
// Stellar reaction CRIT Rate also reaches the wearer's non-Cryo Stellar hits (e.g. Electro
// Stellar-Conduct), so the extra 20% is only given to Cryo wearers, whose Stellar hits are Cryo.
export const set4_stellar_critRate_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_critRate_`,
    greaterEq(
      input.artSet[key],
      4,
      equal(condRadiance, 'on', equal(input.charEle, 'cryo', percent(0.2)))
    ),
  ]
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2_atk_,
    cryo_critRate_: set4_cryo_critRate_,
    ...set4_stellar_critRate_obj,
  },
})
