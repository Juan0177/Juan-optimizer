import { objKeyValMap, objMap } from '@genshin-optimizer/common/util'
import {
  allElementKeys,
  allElementWithPhyKeys,
} from '@genshin-optimizer/gi/consts'
import { markPartyWide } from '@genshin-optimizer/gi/uidata'
import {
  equal,
  greaterEq,
  inferInfoMut,
  infoMut,
  input,
  percent,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { activeCharBuff, condReadNode } from './sheetUtil'

export const teamSize = sum(...allElementKeys.map((ele) => tally[ele]))

// Protective Canopy
export const pcNodes = objKeyValMap(allElementWithPhyKeys, (e) => [
  `${e}_res_`,
  activeCharBuff(input.charKey, greaterEq(tally.ele, 4, percent(0.15)), {
    path: `${e}_res_`,
  }),
])

// Fervent Flames
export const [ffNodeDisp, ffNode] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.pyro, 2, percent(0.25))),
  { path: 'atk_' }
)

// Soothing Waters
export const [swNodeDisp, swNode] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.hydro, 2, percent(0.25))),
  { path: 'hp_' }
)

//ShatteringIce
export const condSIPath = ['resonance', 'ShatteringIce']
export const condSI = condReadNode(condSIPath)
export const [siNodeDisp, siNode] = activeCharBuff(
  input.charKey,
  greaterEq(
    teamSize,
    4,
    greaterEq(tally.cryo, 2, equal(condSI, 'on', percent(0.15)))
  ),
  { path: 'critRate_' }
)

// Impetuous Winds
export const [iwNodeStamDisp, iwNodeStam] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.anemo, 2, percent(-0.15))),
  { path: 'staminaDec_' }
)
export const [iwNodeMoveDisp, iwNodeMove] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.anemo, 2, percent(0.1))),
  { path: 'moveSPD_' }
)
export const [iwNodeCDDisp, iwNodeCD] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.anemo, 2, percent(-0.05))),
  { path: 'cdRed_' }
)

// Enduring Rock
export const condERShieldPath = ['resonance', 'EnduringRock']
export const condERShield = condReadNode(condERShieldPath)
export const condERHitPath = ['resonance', 'EnduringRockHit']
export const condERHit = condReadNode(condERHitPath)
export const [erNodeshield_disp, erNodeshield_] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.geo, 2, percent(0.15))),
  { path: 'shield_' }
)
export const [erNodeDMG_resonanceDisp, erNodeDMG_resonance] = activeCharBuff(
  input.charKey,
  greaterEq(
    teamSize,
    4,
    greaterEq(tally.geo, 2, equal(condERShield, 'on', percent(0.15)))
  ),
  { path: 'all_dmg_' }
)
const [, erNodeDMG_] = activeCharBuff(target.charKey, erNodeDMG_resonance, {
  path: 'all_dmg_',
})
export const [erNodeRes_disp, erNodeRes_] = activeCharBuff(
  input.charKey,
  greaterEq(
    teamSize,
    4,
    greaterEq(tally.geo, 2, equal(condERHit, 'on', percent(-0.2)))
  ),
  { path: 'geo_enemyRes_' }
)

// Sprawling Greenery
export const condSG2elePath = ['resonance', 'SprawlingCanopy2ele']
export const condSG2ele = condReadNode(condSG2elePath)
export const condSG3elePath = ['resonance', 'SprawlingCanopy3ele']
export const condSG3ele = condReadNode(condSG3elePath)
export const [sgBase_eleMasDisp, sgBase_eleMas] = activeCharBuff(
  input.charKey,
  greaterEq(teamSize, 4, greaterEq(tally.dendro, 2, 50)),
  { path: 'eleMas' }
)
export const [sg2ele_eleMasDisp, sg2ele_eleMas] = activeCharBuff(
  input.charKey,
  greaterEq(
    teamSize,
    4,
    greaterEq(tally.dendro, 2, equal(condSG2ele, 'on', 30))
  ),
  { path: 'eleMas' }
)
export const [sg3ele_eleMasDisp, sg3ele_eleMas] = activeCharBuff(
  input.charKey,
  greaterEq(
    teamSize,
    4,
    greaterEq(tally.dendro, 2, equal(condSG3ele, 'on', 20))
  ),
  { path: 'eleMas' }
)

export const resonanceData = markPartyWide(
  inferInfoMut({
    teamBuff: {
      premod: {
        ...objMap(pcNodes, ([_nodeDisp, node]) => node),
        atk_: ffNode,
        hp_: swNode,
        staminaDec_: iwNodeStam,
        moveSPD_: iwNodeMove,
        cdRed_: iwNodeCD,
        shield_: erNodeshield_,
        geo_enemyRes_: erNodeRes_,
        eleMas: infoMut(sum(sgBase_eleMas, sg2ele_eleMas, sg3ele_eleMas), {
          pivot: true,
        }),
        all_dmg_: erNodeDMG_,
      },
      total: {
        critRate_: siNode,
      },
    },
  }),
  'resonance'
)
infoMut(erNodeDMG_resonanceDisp, { isTeamBuff: false })
