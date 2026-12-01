import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { markPartyWide } from '@genshin-optimizer/gi/uidata'
import {
  equal,
  greaterEq,
  inferInfoMut,
  input,
  lookup,
  mergeData,
  naught,
  percent,
  sum,
  tally,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { activeCharBuff, condReadNode } from './sheetUtil'

const stellarconductMultipliers = [
  0, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1,
]
const cryo_electro_dmg_arr = [
  0.2, 0.29, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38, 0.39, 0.4,
]

export const condPolestarStacksPath = ['reaction', 'polestarStacks']
export const condPolestarStacks = condReadNode(condPolestarStacksPath)

export const polestarStacksArr = range(0, stellarconductMultipliers.length - 1)
export const [
  polestarStacks_stellarconduct_mult_disp,
  polestarStacks_stellarconduct_mult_,
] = activeCharBuff(
  input.charKey,
  greaterEq(
    sum(tally.cryo, tally.electro),
    1,
    lookup(
      condPolestarStacks,
      objKeyMap(polestarStacksArr, (stack) =>
        percent(stellarconductMultipliers[stack])
      ),
      naught
    )
  ),
  { path: 'stellarconduct_mult_' }
)
export const [polestarStacks_cryo_dmg_disp, polestarStacks_cryo_dmg_] =
  activeCharBuff(
    input.charKey,
    greaterEq(
      sum(tally.cryo, tally.electro),
      1,
      lookup(
        condPolestarStacks,
        objKeyMap(polestarStacksArr, (stack) =>
          percent(cryo_electro_dmg_arr[stack])
        ),
        naught
      )
    ),
    { path: 'cryo_dmg_' }
  )
export const [polestarStacks_electro_dmg_disp, polestarStacks_electro_dmg_] =
  activeCharBuff(
    input.charKey,
    greaterEq(
      sum(tally.cryo, tally.electro),
      1,
      lookup(
        condPolestarStacks,
        objKeyMap(polestarStacksArr, (stack) =>
          percent(cryo_electro_dmg_arr[stack])
        ),
        naught
      )
    ),
    { path: 'electro_dmg_' }
  )

export const condSuperconductPath = ['reaction', 'superconduct']
export const condSuperconduct = condReadNode(condSuperconductPath)
export const condOppInsidePolePath = ['reaction', 'oppInsidePole']
export const condOppInsidePole = condReadNode(condOppInsidePolePath)
export const [
  superconduct_physical_enemyRes_disp,
  superconduct_physical_enemyRes_,
] = activeCharBuff(
  input.charKey,
  greaterEq(
    sum(tally.cryo, tally.electro),
    1,
    equal(condSuperconduct, 'on', -0.4)
  ),
  {
    path: 'physical_enemyRes_',
  }
)
const [, oppInsidePole_physical_enemyRes_] = activeCharBuff(
  input.charKey,
  greaterEq(
    sum(tally.cryo, tally.electro),
    1,
    equal(condOppInsidePole, 'on', unequal(condSuperconduct, 'on', -0.4))
  ),
  { path: 'physical_enemyRes_' }
)

export const reactionData = markPartyWide(
  mergeData([
    inferInfoMut({
      teamBuff: {
        premod: {
          stellarconduct_mult_: polestarStacks_stellarconduct_mult_,
          cryo_dmg_: polestarStacks_cryo_dmg_,
          electro_dmg_: polestarStacks_electro_dmg_,
          physical_enemyRes_: superconduct_physical_enemyRes_,
        },
      },
    }),
    inferInfoMut({
      teamBuff: {
        premod: {
          physical_enemyRes_: oppInsidePole_physical_enemyRes_,
        },
      },
    }),
  ]),
  'reaction'
)
