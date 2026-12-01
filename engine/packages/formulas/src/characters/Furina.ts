import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats, getCharEle } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  lookup,
  min,
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Furina' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 4
    ],
    bladeThornDmg: skillParam_gen.auto[9],
    bladeThornInterval: skillParam_gen.auto[10][0],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    bubbleDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    usherDmg: skillParam_gen.skill[s++],
    chevalDmg: skillParam_gen.skill[s++],
    crabDmg: skillParam_gen.skill[s++],
    usherHp: skillParam_gen.skill[s++][0],
    chevalHp: skillParam_gen.skill[s++][0],
    crabHp: skillParam_gen.skill[s++][0],
    streamsHealBase: skillParam_gen.skill[s++],
    streamsHealFlat: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    fanfarePerHp: skillParam_gen.burst[b++][0],
    maxFanfare: skillParam_gen.burst[b++][0],
    dmgIncRatio: skillParam_gen.burst[b++],
    heal_ratio: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
    interval: skillParam_gen.passive1[1][0],
    heal: skillParam_gen.passive1[2][0],
  },
  passive2: {
    member_dmg_: skillParam_gen.passive2[0][0],
    max_member_dmg_: skillParam_gen.passive2[1][0],
    interval_dec_: skillParam_gen.passive2[2][0],
    max_interval_dec_: skillParam_gen.passive2[3][0],
  },
  constellation1: {
    bonusFanfare: skillParam_gen.constellation1[0],
    fanfareLimitInc: skillParam_gen.constellation1[1],
  },
  constellation2: {
    idk: skillParam_gen.constellation2[0],
    hp_: skillParam_gen.constellation2[1],
    stacks: skillParam_gen.constellation2[2],
    fanfare_gain_: skillParam_gen.constellation2[3],
    max_hp_: skillParam_gen.constellation2[4],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    auto_dmgInc: skillParam_gen.constellation6[1],
    ousiaCd: skillParam_gen.constellation6[2],
    ousiaHeal: skillParam_gen.constellation6[3],
    ousiaDuration: skillParam_gen.constellation6[4],
    pneumaHpCost: skillParam_gen.constellation6[5],
    pneumaAuto_dmgInc: skillParam_gen.constellation6[6],
    triggers: skillParam_gen.constellation6[7],
  },
} as const

export const [condSkillHpConsumeStacksPath, condSkillHpConsumeStacks] = cond(
  key,
  'skillHpConsumeStacks'
)
export const skillHpConsumeStacksArr = range(1, 4)
export const member_mult_ = lookup(
  condSkillHpConsumeStacks,
  objKeyMap(skillHpConsumeStacksArr, (stack) => percent(1 + 0.1 * stack)),
  one
)

export const [condBurstFanfarePath, condBurstFanfare] = cond(
  key,
  'burstFanfare'
)
const clampedFanfareNum = lookup(
  condBurstFanfare,
  objKeyMap(
    range(0, dm.burst.maxFanfare + dm.constellation1.fanfareLimitInc),
    (stacks) =>
      stacks > 450
        ? greaterEq(input.constellation, 1, stacks)
        : constant(stacks)
  ),
  naught
)
export const burstFanfare_all_dmg_ = prod(
  clampedFanfareNum,
  subscript(input.total.burstIndex, dm.burst.dmgIncRatio, {
    unit: '%',
    fixed: 2,
  })
)
export const burstFanfare_incHeal_ = prod(
  clampedFanfareNum,
  subscript(input.total.burstIndex, dm.burst.heal_ratio, {
    unit: '%',
    fixed: 2,
  })
)

const a4Member_dmg_ = greaterEq(
  input.asc,
  4,
  min(
    prod(percent(dm.passive2.member_dmg_), input.total.hp, percent(1 / 1000)),
    percent(dm.passive2.max_member_dmg_)
  )
)
const member_addl: Data = {
  premod: {
    skill_dmg_: a4Member_dmg_,
  },
}

export const [condC2OverstackPath, condC2Overstack] = cond(key, 'c2Overstack')
export const c2Overstack_hp_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2Overstack,
    objKeyMap(range(0, dm.constellation2.stacks), (stack) =>
      prod(stack, percent(dm.constellation2.hp_, { fixed: 2 }))
    ),
    naught
  )
)

export const [condc6Path, condc6] = cond(key, 'c6')
export const [condC6PneumaPath, condC6Pneuma] = cond(key, 'c6Pneuma')

const c6_infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr(condc6, 'on', 'hydro')
)
const c6_auto_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condc6,
    'on',
    prod(percent(dm.constellation6.auto_dmgInc), input.total.hp)
  )
)
export const c6_normal_dmgInc = infoMut(
  { ...c6_auto_dmgInc },
  { path: 'normal_dmgInc' }
)
export const c6_charged_dmgInc = infoMut(
  { ...c6_auto_dmgInc },
  { path: 'charged_dmgInc' }
)
export const c6_plunging_dmgInc = infoMut(
  { ...c6_auto_dmgInc },
  { path: 'plunging_dmgInc' }
)

const c6Pneuma_auto_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condc6,
    'on',
    equal(
      condC6Pneuma,
      'on',
      prod(percent(dm.constellation6.pneumaAuto_dmgInc), input.total.hp)
    )
  )
)
export const c6Pneuma_normal_dmgInc = infoMut(
  { ...c6Pneuma_auto_dmgInc },
  { path: 'normal_dmgInc' }
)
export const c6Pneuma_charged_dmgInc = infoMut(
  { ...c6Pneuma_auto_dmgInc },
  { path: 'charged_dmgInc' }
)
export const c6Pneuma_plunging_impact_dmgInc = infoMut(
  { ...c6Pneuma_auto_dmgInc },
  { path: 'plunging_dmgInc' }
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [
        i,
        dmgNode('atk', arr, 'normal', {
          premod: {
            normal_dmgInc: sum(c6_normal_dmgInc, c6Pneuma_normal_dmgInc),
          },
        }),
      ])
    ),
    thornBladeDmg: dmgNode('atk', dm.normal.bladeThornDmg, 'normal', {
      premod: {
        normal_dmgInc: c6_normal_dmgInc,
      },
      hit: {
        ele: constant(getCharEle(key)),
        reaction: constant(''),
      },
    }),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    bubbleDmg: dmgNode('hp', dm.skill.bubbleDmg, 'skill'),
    usherDmg: dmgNode(
      'hp',
      dm.skill.usherDmg,
      'skill',
      member_addl,
      member_mult_
    ),
    chevalDmg: dmgNode(
      'hp',
      dm.skill.chevalDmg,
      'skill',
      member_addl,
      member_mult_
    ),
    crabDmg: dmgNode(
      'hp',
      dm.skill.crabDmg,
      'skill',
      member_addl,
      member_mult_
    ),
    streamsHeal: healNodeTalent(
      'hp',
      dm.skill.streamsHealBase,
      dm.skill.streamsHealFlat,
      'skill'
    ),
  },
  burst: {
    skillDmg: dmgNode('hp', dm.burst.skillDmg, 'burst'),
  },
  passive1: {
    heal: greaterEq(input.asc, 1, healNode('hp', percent(dm.passive1.heal), 0)),
  },
  passive2: {
    member_dmg_: a4Member_dmg_,
  },
  constellation6: {
    c6_normal_dmgInc,
    c6_charged_dmgInc,
    c6_plunging_dmgInc,
    heal: greaterEq(
      input.constellation,
      6,
      healNode('hp', percent(dm.constellation6.ousiaHeal), 0)
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    hp_: c2Overstack_hp_,
    charged_dmgInc: sum(c6_charged_dmgInc, c6Pneuma_charged_dmgInc),
    plunging_dmgInc: c6_plunging_dmgInc,
    plunging_impact_dmgInc: c6Pneuma_plunging_impact_dmgInc,
  },
  infusion: {
    nonOverridableSelf: c6_infusion,
  },
  teamBuff: {
    premod: {
      all_dmg_: burstFanfare_all_dmg_,
      incHeal_: burstFanfare_incHeal_,
    },
  },
})
infoMut(dmgFormulas.passive2.member_dmg_, { unit: '%' })
