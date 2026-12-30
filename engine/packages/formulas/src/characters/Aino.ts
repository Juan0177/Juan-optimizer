import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Aino' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
    ],
  },
  charged: {
    cyclicDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg1: skillParam_gen.skill[s++],
    dmg2: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    ballDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    burst_dmg_: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    eleMas: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    atkDmg: skillParam_gen.constellation2[0],
    eleMasDmg: skillParam_gen.constellation2[1],
    cd: skillParam_gen.constellation2[2],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    ec_bloom_lc_lb_dmg_: skillParam_gen.constellation6[0],
    gleam_ec_bloom_lc_lb_dmg_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const a4_burst_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.burst_dmg_), input.total.eleMas)
)

export const [condC1AfterSkillOrBurstPath, condC1AfterSkillOrBurst] = cond(
  key,
  'c1AfterSkillOrBurst'
)
export const c1AfterSkill_self_eleMas = greaterEq(
  input.constellation,
  1,
  equal(condC1AfterSkillOrBurst, 'on', dm.constellation1.eleMas)
)
export const c1AfterSkill_active_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(condC1AfterSkillOrBurst, 'on', dm.constellation1.eleMas)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c1AfterSkill_active_eleMas = equal(
  target.charKey,
  input.activeCharKey,
  unequal(input.activeCharKey, key, c1AfterSkill_active_eleMasDisp)
)

export const [condC6AfterBurstPath, condC6AfterBurst] = cond(
  key,
  'c6AfterBurst'
)
const c6AfterBurst_electrocharged_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(condC6AfterBurst, 'on', percent(dm.constellation6.ec_bloom_lc_lb_dmg_))
)
const c6AfterBurst_bloom_dmg_ = { ...c6AfterBurst_electrocharged_dmg_ }
const c6AfterBurst_lunarcharged_dmg_ = { ...c6AfterBurst_electrocharged_dmg_ }
const c6AfterBurst_lunarbloom_dmg_ = { ...c6AfterBurst_electrocharged_dmg_ }
const c6AfterBurst_lunarcrystallize_dmg_ = {
  ...c6AfterBurst_electrocharged_dmg_,
}
const c6AfterBurst_gleam_electrocharged_dmg_ = greaterEq(
  tally.moonsign,
  2,
  greaterEq(
    input.constellation,
    6,
    equal(
      condC6AfterBurst,
      'on',
      percent(dm.constellation6.gleam_ec_bloom_lc_lb_dmg_)
    )
  )
)
const c6AfterBurst_gleam_bloom_dmg_ = {
  ...c6AfterBurst_gleam_electrocharged_dmg_,
}
const c6AfterBurst_gleam_lunarcharged_dmg_ = {
  ...c6AfterBurst_gleam_electrocharged_dmg_,
}
const c6AfterBurst_gleam_lunarbloom_dmg_ = {
  ...c6AfterBurst_gleam_electrocharged_dmg_,
}
const c6AfterBurst_gleam_lunarcrystallize_dmg_ = {
  ...c6AfterBurst_gleam_electrocharged_dmg_,
}
export const c6AfterBurst_total_electrocharged_dmg_disp = infoMut(
  sum(c6AfterBurst_electrocharged_dmg_, c6AfterBurst_gleam_electrocharged_dmg_),
  { path: 'electrocharged_dmg_', isTeamBuff: true }
)
const c6AfterBurst_total_electrocharged_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6AfterBurst_total_electrocharged_dmg_disp
)
export const c6AfterBurst_total_bloom_dmg_disp = infoMut(
  sum(c6AfterBurst_bloom_dmg_, c6AfterBurst_gleam_bloom_dmg_),
  { path: 'bloom_dmg_', isTeamBuff: true }
)
const c6AfterBurst_total_bloom_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6AfterBurst_total_bloom_dmg_disp
)
export const c6AfterBurst_total_lunarcharged_dmg_disp = infoMut(
  sum(c6AfterBurst_lunarcharged_dmg_, c6AfterBurst_gleam_lunarcharged_dmg_),
  { path: 'lunarcharged_dmg_', isTeamBuff: true }
)
const c6AfterBurst_total_lunarcharged_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6AfterBurst_total_lunarcharged_dmg_disp
)
export const c6AfterBurst_total_lunarbloom_dmg_disp = infoMut(
  sum(c6AfterBurst_lunarbloom_dmg_, c6AfterBurst_gleam_lunarbloom_dmg_),
  { path: 'lunarbloom_dmg_', isTeamBuff: true }
)
const c6AfterBurst_total_lunarbloom_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6AfterBurst_total_lunarbloom_dmg_disp
)
export const c6AfterBurst_total_lunarcrystallize_dmg_disp = infoMut(
  sum(
    c6AfterBurst_lunarcrystallize_dmg_,
    c6AfterBurst_gleam_lunarcrystallize_dmg_
  ),
  { path: 'lunarcrystallize_dmg_', isTeamBuff: true }
)
const c6AfterBurst_total_lunarcrystallize_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6AfterBurst_total_lunarcrystallize_dmg_disp
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    cyclicDmg: dmgNode('atk', dm.charged.cyclicDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg1: dmgNode('atk', dm.skill.dmg1, 'skill'),
    dmg2: dmgNode('atk', dm.skill.dmg2, 'skill'),
  },
  burst: {
    ballDmg: dmgNode('atk', dm.burst.ballDmg, 'burst'),
  },
  passive2: {
    a4_burst_dmgInc,
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        sum(
          prod(percent(dm.constellation2.atkDmg), input.total.atk),
          prod(percent(dm.constellation2.eleMasDmg), input.total.eleMas)
        ),
        'burst'
      )
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    burst_dmgInc: a4_burst_dmgInc,
    eleMas: c1AfterSkill_self_eleMas,
  },
  teamBuff: {
    premod: {
      eleMas: c1AfterSkill_active_eleMas,
      electrocharged_dmg_: c6AfterBurst_total_electrocharged_dmg_,
      bloom_dmg_: c6AfterBurst_total_bloom_dmg_,
      lunarcharged_dmg_: c6AfterBurst_total_lunarcharged_dmg_,
      lunarbloom_dmg_: c6AfterBurst_total_lunarbloom_dmg_,
      lunarcrystallize_dmg_: c6AfterBurst_total_lunarcrystallize_dmg_,
    },
  },
  flags: { isMoonsign: constant(1) },
})
