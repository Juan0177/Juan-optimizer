import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  active,
  compareEq,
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
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Linnea' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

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
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    pummelerDmg: skillParam_gen.skill[s++], // x2
    hammerDmg: skillParam_gen.skill[s++],
    crushDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    initialHealFlat: skillParam_gen.burst[b++],
    initialHealMult: skillParam_gen.burst[b++],
    continuousHealFlat: skillParam_gen.burst[b++],
    continuousHealMult: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    geo_enemyRes_: skillParam_gen.passive1[0][0],
    gleamGeo_enemyRes_: skillParam_gen.passive1[1][0],
  },
  passive2: {
    eleMas: skillParam_gen.passive2[0][0],
  },
  passive3: {
    base_lunarcrystallize_dmg_: skillParam_gen.passive3![0][0],
    maxBase_lunarcrystallize_dmg_: skillParam_gen.passive3![1][0],
  },
  passive: {
    dmg: skillParam_gen.passive![0][0],
  },
  constellation1: {
    stacks: skillParam_gen.constellation1[0],
    maxStacks: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
    lunarcrystallize_dmgInc: skillParam_gen.constellation1[3],
    lumiMaxStacksConsume: skillParam_gen.constellation1[4],
    lumi_dmgInc: skillParam_gen.constellation1[5],
  },
  constellation2: {
    hydroGeo_critDMG_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    lumi_critDMG_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    duration: skillParam_gen.constellation4[0],
    self_def_: skillParam_gen.constellation4[1],
    team_def_: skillParam_gen.constellation4[2],
  },
  constellation6: {
    lunarcrystallize_specialDmg_: skillParam_gen.constellation6[0],
    stacksConsumed: skillParam_gen.constellation6[1],
    lunarcrystallize_dmgInc: skillParam_gen.constellation6[2],
  },
} as const

export const a0_lunarcrystallize_baseDmg_ = min(
  prod(
    percent(dm.passive3.base_lunarcrystallize_dmg_),
    input.total.def,
    1 / 100
  ),
  percent(dm.passive3.maxBase_lunarcrystallize_dmg_)
)

export const [condA1LumiPath, condA1Lumi] = cond(key, 'a1Lumi')
export const a1Lumi_geo_enemyRes_ = greaterEq(
  input.asc,
  1,
  equal(
    condA1Lumi,
    'on',
    threshold(
      tally.moonsign,
      2,
      -dm.passive1.gleamGeo_enemyRes_,
      -dm.passive1.geo_enemyRes_
    )
  )
)

const a4_eleMas = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.eleMas), input.premod.def)
)
export const a4Active_teammate_eleMasDisp = equal(active.flags.isMoonsign, 1, {
  ...a4_eleMas,
})
export const a4Active_teammate_eleMas = equal(
  input.activeCharKey,
  target.charKey,
  a4Active_teammate_eleMasDisp
)
export const a4Active_self_eleMas = unequal(active.flags.isMoonsign, 1, {
  ...a4_eleMas,
})

export const [condC1TeamStacksPath, condC1TeamStacks] = cond(
  key,
  'c1TeamStacks'
)
export const c1TeamStacks_lunarcrystallize_dmgInc = greaterEq(
  input.constellation,
  1,
  equal(
    condC1TeamStacks,
    'on',
    prod(
      threshold(
        input.constellation,
        6,
        percent(
          dm.constellation6.stacksConsumed *
            dm.constellation6.lunarcrystallize_dmgInc *
            dm.constellation1.lunarcrystallize_dmgInc
        ),
        percent(dm.constellation1.lunarcrystallize_dmgInc)
      ),
      input.total.def
    )
  )
)
export const c1LumiStacksArrForC6 = range(
  1,
  dm.constellation1.lumiMaxStacksConsume * 2
)
export const [condC1LumiStacksPath, condC1LumiStacks] = cond(
  key,
  'c1LumiStacks'
)
const c1LumiStacks = lookup(
  condC1LumiStacks,
  objKeyMap(c1LumiStacksArrForC6, (s) =>
    s > dm.constellation1.lumiMaxStacksConsume
      ? greaterEq(input.constellation, 6, s)
      : constant(s)
  ),
  naught
)
export const c1LumiStacks_lunarcrystallize_dmgInc = greaterEq(
  input.constellation,
  1,
  prod(
    c1LumiStacks,
    threshold(
      input.constellation,
      6,
      percent(
        dm.constellation6.lunarcrystallize_dmgInc *
          dm.constellation1.lumi_dmgInc
      ),
      percent(dm.constellation1.lumi_dmgInc)
    ),
    input.total.def
  )
)

export const [condC2MoondriftPath, condC2Moondrift] = cond(key, 'c2Moondrift')
export const c2Moondrift_hydroGeo_critDMG_ = greaterEq(
  input.constellation,
  2,
  equal(
    condC2Moondrift,
    'on',
    greaterEq(
      sum(equal(target.charEle, 'hydro', 1), equal(target.charEle, 'geo', 1)),
      1,
      dm.constellation2.hydroGeo_critDMG_
    )
  )
)
export const c2Lumi_critDMG_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(condC2Moondrift, 'on', dm.constellation2.lumi_critDMG_)
  ),
  { unit: '%' }
)

export const [condC4MoondriftPath, condC4Moondrift] = cond(key, 'c4Moondrift')
export const c4Moondrift_active_def_disp = greaterEq(
  input.constellation,
  4,
  equal(condC4Moondrift, 'on', dm.constellation4.team_def_)
)
export const c4Moondrift_active_def_ = equal(
  input.activeCharKey,
  target.charKey,
  c4Moondrift_active_def_disp
)
export const c4Moondrift_self_def_ = greaterEq(
  input.constellation,
  4,
  equal(condC4Moondrift, 'on', dm.constellation4.self_def_)
)

export const c6Gleam_lunarcrystallize_specialDmg_ = greaterEq(
  input.constellation,
  6,
  greaterEq(tally.moonsign, 2, dm.constellation6.lunarcrystallize_specialDmg_)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', {
      hit: { ele: constant(ele) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pummelerDmg: dmgNode('def', dm.skill.pummelerDmg, 'skill'),
    hammerDmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.hammerDmg, { unit: '%' }),
      'def',
      'lunarcrystallize'
    ),
    crushDmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.crushDmg, { unit: '%' }),
      'def',
      'lunarcrystallize',
      {
        premod: {
          // These C1 values do not stack
          lunarcrystallize_dmgInc: infoMut(
            sum(
              c1LumiStacks_lunarcrystallize_dmgInc,
              prod(-1, c1TeamStacks_lunarcrystallize_dmgInc)
            ),
            { pivot: true }
          ),
          critDMG_: c2Lumi_critDMG_,
        },
      }
    ),
  },
  burst: {
    initialHeal: healNodeTalent(
      'def',
      dm.burst.initialHealMult,
      dm.burst.initialHealFlat,
      'burst'
    ),
    continuousHeal: healNodeTalent(
      'def',
      dm.burst.continuousHealMult,
      dm.burst.continuousHealFlat,
      'burst'
    ),
  },
  passive2: {
    a4_eleMas: compareEq(
      active.flags.isMoonsign,
      1,
      a4Active_teammate_eleMasDisp,
      unequal(active.flags.isMoonsign, 1, a4Active_self_eleMas)
    ),
  },
  passive3: {
    a0_lunarcrystallize_baseDmg_,
  },
  passive: {
    fullyAimed: dmgNode(
      'atk',
      dm.charged.fullyAimed,
      'charged',
      {
        hit: { ele: constant(ele) },
      },
      percent(dm.passive.dmg)
    ),
  },
}
export const skillBoostC3 = greaterEq(input.constellation, 3, 3)
export const burstBoostC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstBoostC5,
    skillBoost: skillBoostC3,
    eleMas: a4Active_self_eleMas,
    def_: c4Moondrift_self_def_,
  },
  teamBuff: {
    premod: {
      lunarcrystallize_baseDmg_: a0_lunarcrystallize_baseDmg_,
      geo_enemyRes_: a1Lumi_geo_enemyRes_,
      eleMas: a4Active_teammate_eleMas,
      lunarcrystallize_dmgInc: c1TeamStacks_lunarcrystallize_dmgInc,
      critDMG_: c2Moondrift_hydroGeo_critDMG_,
      def_: c4Moondrift_active_def_,
      lunarcrystallize_specialDmg_: c6Gleam_lunarcrystallize_specialDmg_,
    },
  },
  flags: { isMoonsign: constant(1) },
})
infoMut(a4Active_teammate_eleMasDisp, a4Active_teammate_eleMas.info!)
infoMut(c4Moondrift_active_def_disp, c4Moondrift_active_def_.info!)
