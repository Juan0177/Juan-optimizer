import { objKeyValMap } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lessThan,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Xilonen' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[(a += 2)], // 2x2
      skillParam_gen.auto[++a], // 3
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  nightsoul: {
    hitArr: [
      skillParam_gen.auto[++a],
      skillParam_gen.auto[++a],
      skillParam_gen.auto[++a],
      skillParam_gen.auto[++a],
    ],
  },
  skill: {
    rushDmg: skillParam_gen.skill[s++],
    enemyRes_: skillParam_gen.skill[s++].map((val) => -val),
    sourceDuration: skillParam_gen.skill[s++][0],
    nsPointTimeLimit: skillParam_gen.skill[s++][0],
    nsPointLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    healMult: skillParam_gen.burst[b++],
    healFlat: skillParam_gen.burst[b++],
    healDuration: skillParam_gen.burst[b++][0],
    beatDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    nsPointGain: skillParam_gen.passive1[0][0],
    dmg_: skillParam_gen.passive1[1][0],
  },
  passive2: {
    cd: skillParam_gen.passive2[0][0],
    def_: skillParam_gen.passive2[1][0],
    duration: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    nsPointConsumeReduce: skillParam_gen.constellation1[0],
  },
  constellation2: {
    pyro_atk_: skillParam_gen.constellation2[0],
    hydro_hp_: skillParam_gen.constellation2[1],
    cryo_critDMG_: skillParam_gen.constellation2[2],
    geo_critDMG_: skillParam_gen.constellation2[3],
    electro_energy: skillParam_gen.constellation2[4],
    electro_burstCdReduce: skillParam_gen.constellation2[5],
  },
  constellation4: {
    dmgInc: skillParam_gen.constellation4[0],
    triggerQuota: skillParam_gen.constellation4[1],
    duration: skillParam_gen.constellation4[2],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    dmgInc: skillParam_gen.constellation6[1],
    cd: skillParam_gen.constellation6[2],
    heal: skillParam_gen.constellation6[3],
  },
} as const

export const [condSourceActivePath, condSourceActive] = cond(
  key,
  'sourceActive'
)
export const [condNsBlessingPath, condNsBlessing] = cond(key, 'nsBlessing')
const buffableEle = ['pyro', 'hydro', 'cryo', 'electro'] as const
export const convertedSources = sum(...buffableEle.map((ele) => tally[ele]))
export const geoSourcePossible = lessThan(convertedSources, 3, 1)
const skill_enemyRes_ = subscript(input.total.skillIndex, dm.skill.enemyRes_, {
  unit: '%',
})
export const sourceActive_geo_enemyRes_ = greaterEq(
  sum(
    greaterEq(convertedSources, 2, equal(condSourceActive, 'on', 1)),
    equal(condNsBlessing, 'on', 1),
    greaterEq(input.constellation, 2, 1)
  ),
  1,
  equal(geoSourcePossible, 1, skill_enemyRes_)
)
export const sourceActive_other_enemyRes_ = objKeyValMap(buffableEle, (ele) => [
  `${ele}_enemyRes_`,
  greaterEq(
    convertedSources,
    2,
    equal(condSourceActive, 'on', greaterEq(tally[ele], 1, skill_enemyRes_))
  ),
])

export const a1_normal_dmg_ = greaterEq(
  input.asc,
  1,
  equal(condNsBlessing, 'on', lessThan(convertedSources, 2, dm.passive1.dmg_))
)
export const a1_plunging_dmg_ = { ...a1_normal_dmg_ }

export const [condNsBurstPath, condNsBurst] = cond(key, 'nsBurst')
export const a4_nsBurst_def_ = greaterEq(
  input.asc,
  4,
  equal(condNsBurst, 'on', dm.passive2.def_)
)

const ns_plunge_nodes = plungingDmgNodes('def', dm.plunging, {
  infusion: { nonOverridableSelf: constant('geo') },
})

// Don't need disp node here, since target is always Xilonen in UI
export const c2_sourceActive_geo_all_dmg_ = greaterEq(
  input.constellation,
  2,
  lessThan(
    sourceActive_geo_enemyRes_,
    -0.01,
    equal(target.charEle, 'geo', dm.constellation2.geo_critDMG_)
  )
)
export const c2_sourceActive_pyro_atk_disp = greaterEq(
  input.constellation,
  2,
  greaterEq(
    tally.pyro,
    1,
    equal(condSourceActive, 'on', dm.constellation2.pyro_atk_)
  ),
  { path: 'atk_', isTeamBuff: true }
)
const c2_sourceActive_pyro_atk_ = equal(
  target.charEle,
  'pyro',
  c2_sourceActive_pyro_atk_disp
)
export const c2_sourceActive_hydro_hp_disp = greaterEq(
  input.constellation,
  2,
  greaterEq(
    tally.hydro,
    1,
    equal(condSourceActive, 'on', dm.constellation2.hydro_hp_)
  ),
  { path: 'hp_', isTeamBuff: true }
)
const c2_sourceActive_hydro_hp_ = equal(
  target.charEle,
  'hydro',
  c2_sourceActive_hydro_hp_disp
)
export const c2_sourceActive_cryo_critDMG_disp = greaterEq(
  input.constellation,
  2,
  greaterEq(
    tally.cryo,
    1,
    equal(condSourceActive, 'on', dm.constellation2.cryo_critDMG_)
  ),
  { path: 'critDMG_', isTeamBuff: true }
)
const c2_sourceActive_cryo_critDMG_ = equal(
  target.charEle,
  'cryo',
  c2_sourceActive_cryo_critDMG_disp
)

export const [condC4BloomingPath, condC4Blooming] = cond(key, 'c4Blooming')
export const c4_normal_dmgInc = greaterEq(
  input.constellation,
  4,
  equal(
    condC4Blooming,
    'on',
    prod(percent(dm.constellation4.dmgInc), input.total.def)
  )
)
export const c4_charged_dmgInc = { ...c4_normal_dmgInc }
export const c4_plunging_dmgInc = { ...c4_normal_dmgInc }

export const [condC6ImperishablePath, condC6Imperishable] = cond(
  key,
  'c6Imperishable'
)
export const c6Imperishable_normal_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condC6Imperishable,
    'on',
    prod(percent(dm.constellation6.dmgInc), input.total.def)
  )
)
export const c6Imperishable_plunging_dmgInc = {
  ...c6Imperishable_normal_dmgInc,
}

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
    ...Object.fromEntries(
      dm.nightsoul.hitArr.map((arr, i) => [
        `ns${i}`,
        dmgNode('def', arr, 'normal', {
          infusion: { nonOverridableSelf: constant('geo') },
        }),
      ])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: {
    ...plungingDmgNodes('def', dm.plunging),
    ns_dmg: ns_plunge_nodes.dmg,
    ns_low: ns_plunge_nodes.low,
    ns_high: ns_plunge_nodes.high,
  },
  skill: {
    rushDmg: dmgNode('def', dm.skill.rushDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('def', dm.burst.skillDmg, 'burst'),
    heal: healNodeTalent('def', dm.burst.healMult, dm.burst.healFlat, 'burst'),
    beatDmg: dmgNode('def', dm.burst.beatDmg, 'burst'),
  },
  constellation6: {
    heal: greaterEq(
      input.constellation,
      6,
      customHealNode(prod(input.total.def, percent(dm.constellation6.heal)))
    ),
    c6Imperishable_normal_dmgInc,
    c6Imperishable_plunging_dmgInc,
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    normal_dmg_: a1_normal_dmg_,
    plunging_dmg_: a1_plunging_dmg_,
    def_: a4_nsBurst_def_,
    normal_dmgInc: c6Imperishable_normal_dmgInc,
    plunging_dmgInc: c6Imperishable_plunging_dmgInc,
  },
  teamBuff: {
    premod: {
      geo_enemyRes_: sourceActive_geo_enemyRes_,
      ...sourceActive_other_enemyRes_,
      atk_: c2_sourceActive_pyro_atk_,
      hp_: c2_sourceActive_hydro_hp_,
      all_dmg_: c2_sourceActive_geo_all_dmg_,
      critDMG_: c2_sourceActive_cryo_critDMG_,
      normal_dmgInc: c4_normal_dmgInc,
      charged_dmgInc: c4_charged_dmgInc,
      plunging_dmgInc: c4_plunging_dmgInc,
    },
  },
})
