import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allLunarReactionKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  lunarDmgNode,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNode,
} from './dataUtil'

export const key = 'Columbina' satisfies CharacterKey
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
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    dewDmg: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    continuousDmg: skillParam_gen.skill[s++],
    lchargedDmg: skillParam_gen.skill[s++],
    lbloomDmg: skillParam_gen.skill[s++],
    lcrystallizeDmg: skillParam_gen.skill[s++],
    gravAccumCd: skillParam_gen.skill[s++][0],
    gravAccum: skillParam_gen.skill[s++][0],
    maxGrav: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    lunar_dmg_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    critRate_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
    maxStacks: 3,
  },
  passive3: {
    base_lunar_dmg_: skillParam_gen.passive3![0][0],
    maxBase_lunar_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    interruptRes: skillParam_gen.constellation1[1],
    resDuration: skillParam_gen.constellation1[2],
    shield: skillParam_gen.constellation1[3],
    shieldDuration: skillParam_gen.constellation1[4],
    triggerCd: skillParam_gen.constellation1[5],
    lunar_special_: skillParam_gen.constellation1[6],
  },
  constellation2: {
    gravityRate: skillParam_gen.constellation2[0],
    hp_: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
    atk: skillParam_gen.constellation2[3],
    eleMas: skillParam_gen.constellation2[4],
    def: skillParam_gen.constellation2[5],
    lunar_special_: skillParam_gen.constellation2[6],
  },
  constellation3: {
    lunar_special_: skillParam_gen.constellation3[0],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    lunarcharged_dmg_: skillParam_gen.constellation4[1],
    lunarbloom_dmg_: skillParam_gen.constellation4[2],
    lunarcrystallize_dmg_: skillParam_gen.constellation4[3],
    cd: skillParam_gen.constellation4[4],
    lunar_special_: skillParam_gen.constellation4[5],
  },
  constellation5: {
    lunar_special_: skillParam_gen.constellation5[0],
  },
  constellation6: {
    crit_dmg_: 0.8,
    duration: skillParam_gen.constellation6[0],
    lunar_special_: skillParam_gen.constellation6[1],
  },
} as const

export const [condBurstDomainPath, condBurstDomain] = cond(key, 'burstDomain')
const burstDomain_lunar_dmg_ = equal(
  condBurstDomain,
  'on',
  subscript(input.total.burstIndex, dm.burst.lunar_dmg_)
)
export const burstDomain_lunar_dmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_dmg_`, { ...burstDomain_lunar_dmg_ }]
)

const a0_lunar_baseDmg_ = min(
  prod(percent(dm.passive3.base_lunar_dmg_), input.total.hp, 1 / 1000),
  percent(dm.passive3.maxBase_lunar_dmg_)
)
export const a0_lunar_baseDmg_obj = objKeyValMap(allLunarReactionKeys, (k) => [
  `${k}_baseDmg_`,
  {
    ...a0_lunar_baseDmg_,
  },
])

export const [condA1StacksPath, condA1Stacks] = cond(key, 'a1Stacks')
export const a1StacksArr = range(1, dm.passive1.maxStacks)
export const a1Stacks_critRate_ = greaterEq(
  input.asc,
  1,
  prod(
    lookup(
      condA1Stacks,
      objKeyMap(a1StacksArr, (s) => constant(s)),
      naught
    ),
    percent(dm.passive1.critRate_)
  )
)

const c1Ascendant = greaterEq(
  input.constellation,
  1,
  greaterEq(tally.moonsign, 2, 1)
)
const c1Shield = shieldNode('hp', dm.constellation1.shield, 0)
const c1_lunar_specialDmg_ = greaterEq(
  input.constellation,
  1,
  dm.constellation1.lunar_special_
)
export const c1_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c1_lunar_specialDmg_ }]
)

export const [condC2BrilliancePath, condC2Brilliance] = cond(
  key,
  'c2Brilliance'
)
export const c2Brilliance_hp_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Brilliance, 'on', dm.constellation2.hp_)
)
export const [condC2LunarchargedPath, condC2Lunarcharged] = cond(
  key,
  'c2Lunarcharged'
)
export const c2Lunarcharged_atkDisp = infoMut(
  greaterEq(
    input.constellation,
    2,
    greaterEq(
      tally.moonsign,
      2,
      equal(
        condC2Brilliance,
        'on',
        equal(
          condC2Lunarcharged,
          'lunarcharged',
          prod(percent(dm.constellation2.atk), input.premod.hp)
        )
      )
    )
  ),
  { path: 'atk', isTeamBuff: true }
)
const c2Lunarcharged_atk = equal(
  input.activeCharKey,
  target.charKey,
  c2Lunarcharged_atkDisp
)
export const [condC2LunarbloomPath, condC2Lunarbloom] = cond(
  key,
  'c2Lunarbloom'
)
export const c2Lunarbloom_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    2,
    greaterEq(
      tally.moonsign,
      2,
      equal(
        condC2Brilliance,
        'on',
        equal(
          condC2Lunarbloom,
          'lunarbloom',
          prod(percent(dm.constellation2.eleMas), input.premod.hp)
        )
      )
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c2Lunarbloom_eleMas = equal(
  input.activeCharKey,
  target.charKey,
  c2Lunarbloom_eleMasDisp
)
export const [condC2LunarcrystallizePath, condC2Lunarcrystallize] = cond(
  key,
  'c2Lunarcrystallize'
)
export const c2Lunarcrystallize_defDisp = infoMut(
  greaterEq(
    input.constellation,
    2,
    greaterEq(
      tally.moonsign,
      2,
      equal(
        condC2Brilliance,
        'on',
        equal(
          condC2Lunarcrystallize,
          'lunarcrystallize',
          prod(percent(dm.constellation2.def), input.premod.hp)
        )
      )
    )
  ),
  { path: 'def', isTeamBuff: true }
)
const c2Lunarcrystallize_def = equal(
  input.activeCharKey,
  target.charKey,
  c2Lunarcrystallize_defDisp
)
const c2_lunar_specialDmg_ = greaterEq(
  input.constellation,
  2,
  dm.constellation2.lunar_special_
)
export const c2_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c2_lunar_specialDmg_ }]
)

const c3_lunar_specialDmg_ = greaterEq(
  input.constellation,
  3,
  dm.constellation3.lunar_special_
)
export const c3_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c3_lunar_specialDmg_ }]
)

export const [condC4BuffPath, condC4Buff] = cond(key, 'c4Buff')
export const c4Buff_lunarcharged_dmgInc = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condC4Buff,
      'on',
      prod(percent(dm.constellation4.lunarcharged_dmg_), input.total.hp)
    )
  ),
  { path: 'lunarcharged_dmgInc' }
)
export const c4Buff_lunarbloom_dmgInc = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condC4Buff,
      'on',
      prod(percent(dm.constellation4.lunarbloom_dmg_), input.total.hp)
    )
  ),
  { path: 'lunarbloom_dmgInc' }
)
export const c4Buff_lunarcrystallize_dmgInc = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condC4Buff,
      'on',
      prod(percent(dm.constellation4.lunarcrystallize_dmg_), input.total.hp)
    )
  ),
  { path: 'lunarcrystallize_dmgInc' }
)
const c4_lunar_specialDmg_ = greaterEq(
  input.constellation,
  4,
  dm.constellation4.lunar_special_
)
export const c4_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c4_lunar_specialDmg_ }]
)

const c5_lunar_specialDmg_ = greaterEq(
  input.constellation,
  5,
  dm.constellation5.lunar_special_
)
export const c5_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c5_lunar_specialDmg_ }]
)

export const [condC6LunarchargedPath, condC6Lunarcharged] = cond(
  key,
  'c6Lunarcharged'
)
export const [condC6LunarbloomPath, condC6Lunarbloom] = cond(
  key,
  'c6Lunarbloom'
)
export const [condC6LunarcrystallizePath, condC6Lunarcrystallize] = cond(
  key,
  'c6Lunarcrystallize'
)
export const c6_hydro_critDMG_ = greaterEq(
  input.constellation,
  6,
  greaterEq(
    sum(
      equal(condC6Lunarcharged, 'lunarcharged', 1),
      equal(condC6Lunarbloom, 'lunarbloom', 1),
      equal(condC6Lunarcrystallize, 'lunarcrystallize', 1)
    ),
    1,
    dm.constellation6.crit_dmg_
  )
)
export const c6_electro_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condC6Lunarcharged, 'lunarcharged', dm.constellation6.crit_dmg_)
)
export const c6_dendro_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condC6Lunarbloom, 'lunarbloom', dm.constellation6.crit_dmg_)
)
export const c6_geo_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condC6Lunarcrystallize, 'lunarcrystallize', dm.constellation6.crit_dmg_)
)
const c6_lunar_specialDmg_ = greaterEq(
  input.constellation,
  6,
  dm.constellation6.lunar_special_
)
export const c6_lunar_specialDmg_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c6_lunar_specialDmg_ }]
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    dewDmg: lunarDmgNode(
      subscript(input.total.autoIndex, dm.charged.dewDmg, { unit: '%' }),
      'hp',
      'lunarbloom'
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('hp', dm.skill.skillDmg, 'skill'),
    continuousDmg: dmgNode('hp', dm.skill.continuousDmg, 'skill'),
    lunarchargedDmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.lchargedDmg, { unit: '%' }),
      'hp',
      'lunarcharged',
      {
        premod: {
          lunarcharged_dmgInc: c4Buff_lunarcharged_dmgInc,
        },
      }
    ),
    lunarbloomDmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.lbloomDmg, { unit: '%' }),
      'hp',
      'lunarbloom',
      {
        premod: {
          lunarbloom_dmgInc: c4Buff_lunarbloom_dmgInc,
        },
      }
    ),
    lunarcrystallizeDmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.lcrystallizeDmg, {
        unit: '%',
      }),
      'hp',
      'lunarcrystallize',
      {
        premod: {
          lunarcrystallize_dmgInc: c4Buff_lunarcrystallize_dmgInc,
        },
      }
    ),
  },
  burst: {
    skillDmg: dmgNode('hp', dm.burst.skillDmg, 'burst'),
  },
  passive3: a0_lunar_baseDmg_obj,
  constellation1: {
    shield: equal(c1Ascendant, 1, c1Shield),
    shieldHydro: equal(c1Ascendant, 1, shieldElement('hydro', c1Shield)),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    critRate_: a1Stacks_critRate_,
    hp_: c2Brilliance_hp_,
  },
  teamBuff: {
    premod: {
      ...a0_lunar_baseDmg_obj,
      ...burstDomain_lunar_dmg_obj,
      ...objKeyValMap(allLunarReactionKeys, (k) => {
        const sk = `${k}_specialDmg_` as const
        return [
          sk,
          sum(
            c1_lunar_specialDmg_obj[sk],
            c2_lunar_specialDmg_obj[sk],
            c3_lunar_specialDmg_obj[sk],
            c4_lunar_specialDmg_obj[sk],
            c5_lunar_specialDmg_obj[sk],
            c6_lunar_specialDmg_obj[sk]
          ),
        ]
      }),
      hydro_critDMG_: c6_hydro_critDMG_,
      electro_critDMG_: c6_electro_critDMG_,
      dendro_critDMG_: c6_dendro_critDMG_,
      geo_critDMG_: c6_geo_critDMG_,
      // Even though these are scaling buffs, they are marked as non-extra in-game so they are used in other scaling buffs
      atk: c2Lunarcharged_atk,
      eleMas: c2Lunarbloom_eleMas,
      def: c2Lunarcrystallize_def,
    },
  },
  flags: { isMoonsign: constant(1) },
})
infoMut(dmgFormulas.charged.dewDmg, { multi: 3 })
infoMut(dmgFormulas.skill.lunarbloomDmg, { multi: 5 })
