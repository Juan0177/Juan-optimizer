import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  max,
  min,
  percent,
  prod,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Nilou' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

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
    hit1: skillParam_gen.auto[a++],
    hit2: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    whirl1Dmg: skillParam_gen.skill[s++],
    whirl2Dmg: skillParam_gen.skill[s++],
    illusionDmg: skillParam_gen.skill[s++],
    wheelDmg: skillParam_gen.skill[s++],
    dance1Dmg: skillParam_gen.skill[s++],
    dance2Dmg: skillParam_gen.skill[s++],
    tranquilityAuraDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    lunarPrayerDuration: skillParam_gen.skill[s++][0],
    pirouetteDuration: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    aeonDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    bountyDuration: skillParam_gen.passive1[0][0],
    eleMas: skillParam_gen.passive1[1][0],
    buffDuration: skillParam_gen.passive1[2][0],
  },
  passive2: {
    dmg_: skillParam_gen.passive2[0][0],
    minHp: -skillParam_gen.passive2[1][0],
    maxDmg_: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    illusion_dmg_: skillParam_gen.constellation1[0],
    durationInc: skillParam_gen.constellation1[1],
  },
  constellation2: {
    hydro_enemyRes_: -skillParam_gen.constellation2[0],
    dendro_enemyRes_: -skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    burst_dmg_: skillParam_gen.constellation4[1],
    duration: skillParam_gen.constellation4[2],
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDmg_: skillParam_gen.constellation6[1],
    maxCritRate_: skillParam_gen.constellation6[2],
    maxCritDmg_: skillParam_gen.constellation6[3],
  },
} as const

export const [condA1AfterSkillPath, condA1AfterSkill] = cond(
  key,
  'a1AfterSkill'
)
export const [condA1AfterHitPath, condA1AfterHit] = cond(key, 'a1AfterHit')
export const onlyDendroHydroTeam = greaterEq(
  tally.dendro,
  1,
  equal(tally.ele, 2, 1)
)
export const isGoldenChaliceBountyActive = greaterEq(
  input.asc,
  1,
  equal(onlyDendroHydroTeam, 1, equal(condA1AfterSkill, 'on', 1))
)
export const a1AfterSkillAndHit_eleMas = equal(
  isGoldenChaliceBountyActive,
  1,
  equal(condA1AfterHit, 'on', dm.passive1.eleMas)
)

export const bountifulBloom_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    isGoldenChaliceBountyActive,
    1,
    min(
      prod(
        percent(dm.passive2.dmg_),
        prod(max(sum(input.total.hp, dm.passive2.minHp), 0), 1 / 1000)
      ),
      percent(dm.passive2.maxDmg_)
    )
  )
)

const c1_illusion_dmg_ = greaterEq(
  input.constellation,
  1,
  infoMut(percent(dm.constellation1.illusion_dmg_), {
    name: ct.ch('c1.illusion_dmg_'),
  })
)

export const [condC2HydroPath, condC2Hydro] = cond(key, 'c2Hydro')
export const [condC2DendroPath, condC2Dendro] = cond(key, 'c2Dendro')
export const c2_hydro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(
    isGoldenChaliceBountyActive,
    1,
    equal(condC2Hydro, 'hydro', percent(dm.constellation2.hydro_enemyRes_))
  )
)
export const c2_dendro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(
    isGoldenChaliceBountyActive,
    1,
    equal(condC2Dendro, 'dendro', percent(dm.constellation2.dendro_enemyRes_))
  )
)

export const [condC4AfterPirHitPath, condC4AfterPirHit] = cond(
  key,
  'c4AfterPirHit'
)
export const c4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(condC4AfterPirHit, 'on', percent(dm.constellation4.burst_dmg_))
)

export const c6_critRate_ = greaterEq(
  input.constellation,
  6,
  min(
    prod(percent(dm.constellation6.critRate_), input.total.hp, 1 / 1000),
    percent(dm.constellation6.maxCritRate_)
  )
)
export const c6_critDMG_ = greaterEq(
  input.constellation,
  6,
  min(
    prod(percent(dm.constellation6.critDmg_), input.total.hp, 1 / 1000),
    percent(dm.constellation6.maxCritDmg_)
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.hit1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.hit2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('hp', dm.skill.skillDmg, 'skill'),
    dance1Dmg: dmgNode('hp', dm.skill.dance1Dmg, 'skill'),
    dance2Dmg: dmgNode('hp', dm.skill.dance2Dmg, 'skill'),
    whirl1Dmg: dmgNode('hp', dm.skill.whirl1Dmg, 'skill'),
    whirl2Dmg: dmgNode('hp', dm.skill.whirl2Dmg, 'skill'),
    moonDmg: dmgNode('hp', dm.skill.illusionDmg, 'skill', {
      premod: { skill_dmg_: c1_illusion_dmg_ },
    }),
    wheelDmg: dmgNode('hp', dm.skill.wheelDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('hp', dm.burst.skillDmg, 'burst'),
    aeonDmg: dmgNode('hp', dm.burst.aeonDmg, 'burst'),
  },
  passive2: {
    bountifulBloom_dmg_,
  },
  constellation6: {
    c6_critRate_,
    c6_critDMG_,
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      eleMas: a1AfterSkillAndHit_eleMas,
      bloom_dmg_: bountifulBloom_dmg_,
      hydro_enemyRes_: c2_hydro_enemyRes_,
      dendro_enemyRes_: c2_dendro_enemyRes_,
    },
  },
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    burst_dmg_: c4_burst_dmg_,
    critRate_: c6_critRate_,
    critDMG_: c6_critDMG_,
  },
})
