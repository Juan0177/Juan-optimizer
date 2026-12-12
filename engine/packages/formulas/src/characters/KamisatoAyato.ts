import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'KamisatoAyato' satisfies CharacterKey
const elementKey = 'hydro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4x2
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++], // 1
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmgArr: [
      skillParam_gen.skill[s++],
      skillParam_gen.skill[s++],
      skillParam_gen.skill[s++],
    ],
    stateDuration: skillParam_gen.skill[s++][0],
    stackHpDmgInc: skillParam_gen.skill[s++],
    maxStacks: 4,
    illusionDmg: skillParam_gen.skill[s++],
    illusionDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    normal_dmg_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    stacksGained: skillParam_gen.passive1[0][0],
  },
  passive2: {
    enerThres_: skillParam_gen.passive2[0][0],
    cd: skillParam_gen.passive2[1][0],
    energyRestore: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    oppHpThres_: skillParam_gen.constellation1[0],
    shunDmg_: skillParam_gen.constellation1[1],
  },
  constellation2: {
    extraStacks: skillParam_gen.constellation2[0],
    stackThresh: 3,
    hp_: skillParam_gen.constellation2[1],
  },
  constellation4: {
    atkSPD: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    extraStrikes: 2,
    dmg: skillParam_gen.constellation6[0],
  },
} as const

export const [condSkillStacksPath, condSkillStacks] = cond(key, 'skillStacks')
export const skillStacks_dmgInc = lookup(
  condSkillStacks,
  Object.fromEntries(
    range(1, 5).map((stacks) => [
      stacks,
      // Only allow 5th stack for c2+
      stacks === 5
        ? greaterEq(
            input.constellation,
            2,
            prod(
              stacks,
              subscript(input.total.skillIndex, dm.skill.stackHpDmgInc, {
                unit: '%',
              }),
              input.total.hp
            )
          )
        : prod(
            stacks,
            subscript(input.total.skillIndex, dm.skill.stackHpDmgInc, {
              unit: '%',
            }),
            input.total.hp
          ),
    ])
  ),
  naught
)

export const [condBurstInAreaPath, condBurstInArea] = cond(key, 'burstInArea')
export const burst_normal_dmg_Disp = infoMut(
  equal(
    condBurstInArea,
    'on',
    subscript(input.total.burstIndex, dm.burst.normal_dmg_)
  ),
  { path: 'normal_dmg_' }
)
const burst_normal_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  burst_normal_dmg_Disp
)

export const [condC1OppHpPath, condC1OppHp] = cond(key, 'c1OppHp')
export const c1Shun_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    enemyHpUptime(condC1OppHp, 'on', dm.constellation1.shunDmg_)
  ),
  { unit: '%' }
)

export const c2_hp_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condSkillStacks,
    Object.fromEntries(
      range(dm.constellation2.stackThresh, 5).map((stacks) => [
        stacks,
        percent(dm.constellation2.hp_),
      ])
    ),
    naught
  )
)

export const [condC4AfterBurstPath, condC4AfterBurst] = cond(
  key,
  'c4AfterBurst'
)
export const c4_atkSPD_ = greaterEq(
  input.constellation,
  4,
  equal(condC4AfterBurst, 'on', dm.constellation4.atkSPD)
)

const shunAddl: Data = {
  hit: {
    ele: constant(elementKey),
  },
  premod: {
    normal_dmgInc: skillStacks_dmgInc,
    normal_dmg_: c1Shun_dmg_,
  },
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    ...Object.fromEntries(
      dm.skill.dmgArr.map((arr, i) => [
        `dmg${i}`,
        customDmgNode(
          prod(
            subscript(input.total.skillIndex, arr, { unit: '%' }),
            input.total.atk
          ),
          'normal',
          shunAddl
        ),
      ])
    ),
    illusionDmg: dmgNode('atk', dm.skill.illusionDmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  constellation6: {
    // Not sure if this benefits from C1 or not
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'normal',
        {
          hit: { ele: constant(elementKey) },
          premod: { normal_dmg_: c1Shun_dmg_ },
        }
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      normal_dmg_: burst_normal_dmg_,
      atkSPD_: c4_atkSPD_,
    },
  },
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    hp_: c2_hp_,
  },
})
infoMut(dmgFormulas.constellation6.dmg, {
  multi: dm.constellation6.extraStrikes,
})
