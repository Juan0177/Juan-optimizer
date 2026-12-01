import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode } from './dataUtil'

export const key = 'Faruzan' satisfies CharacterKey
const elementKey = 'anemo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const datamine = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skill_dmg: skillParam_gen.skill[s++],
    vortex_dmg: skillParam_gen.skill[s++],
    galeDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    anemo_dmg_: skillParam_gen.burst[b++],
    giftDuration: skillParam_gen.burst[b++][0],
    anemo_enemyRes_: -skillParam_gen.burst[b++][0],
    riftDuration: skillParam_gen.burst[b++][0],
    polyDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    chargeShotDec_: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    gift_dmgInc: skillParam_gen.passive2[p2++][0],
    cd: skillParam_gen.passive2[p2++][0],
  },
  constellation2: {
    durationInc: skillParam_gen.constellation2[0],
  },
  constellation6: {
    anemo_critDMG_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[0],
  },
} as const

export const [condBurstBenefitPath, condBurstBenefit] = cond(
  key,
  'burstBenefit'
)
export const burstBenefit_anemo_dmg_ = equal(
  condBurstBenefit,
  'on',
  subscript(input.total.burstIndex, datamine.burst.anemo_dmg_)
)

export const [condBurstHitPath, condBurstHit] = cond(key, 'burstHit')
export const burstHit_anemo_enemyRes_ = equal(
  condBurstHit,
  'on',
  datamine.burst.anemo_enemyRes_
)

export const [condA4ActivePath, condA4Active] = cond(key, 'a4Active')

export const [condC6CritPath, condC6Crit] = cond(key, 'c6Crit')
export const c6Benefit_anemo_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condBurstBenefit,
    'on',
    equal(condC6Crit, 'on', datamine.constellation6.anemo_critDMG_)
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    datamine.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', datamine.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', datamine.charged.aimedCharged, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
  },
  plunging: Object.fromEntries(
    Object.entries(datamine.plunging).map(([key, value]) => [
      key,
      dmgNode(
        'atk',
        value,
        key === 'dmg' ? 'plunging_collision' : 'plunging_impact'
      ),
    ])
  ),
  skill: {
    skillDmg: dmgNode('atk', datamine.skill.skill_dmg, 'skill'),
    vortexDmg: dmgNode('atk', datamine.skill.vortex_dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', datamine.burst.dmg, 'burst'),
  },
  passive2: {
    anemo_dmgInc: greaterEq(
      input.asc,
      4,
      equal(
        condBurstBenefit,
        'on',
        equal(
          condA4Active,
          'on',
          prod(percent(datamine.passive2.gift_dmgInc), input.base.atk)
        )
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
  },
  teamBuff: {
    premod: {
      anemo_dmgInc: dmgFormulas.passive2.anemo_dmgInc,
      anemo_dmg_: burstBenefit_anemo_dmg_,
      anemo_enemyRes_: burstHit_anemo_enemyRes_,
      anemo_critDMG_: c6Benefit_anemo_critDMG_,
    },
  },
})
