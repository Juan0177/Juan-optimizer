import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  max,
  min,
  naught,
  percent,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
  shieldElement,
  shieldNode,
} from './dataUtil'

export const key = 'Sigewinne' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
    ],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
    bubble: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    teammateHealMult: skillParam_gen.skill[s++],
    teammateHealFlat: skillParam_gen.skill[s++],
    selfHealMult: skillParam_gen.skill[s++][0],
    bond: skillParam_gen.skill[s++][0],
    bladeDmg: skillParam_gen.skill[s++],
    bladeInterval: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    energyGainPerHp: skillParam_gen.skill[s++][0],
    maxEnergyGain: skillParam_gen.skill[s++][0],
    tier_dmg: 0.05,
    tier_heal: 0.05,
  },
  burst: {
    spoutDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmgInc: skillParam_gen.passive1[0][0],
    maxDmgInc: skillParam_gen.passive1[1][0],
    duration: skillParam_gen.passive1[2][0],
    hydro_dmg_: skillParam_gen.passive1[3][0],
    triggers: skillParam_gen.passive1[4][0],
    hpThresh: skillParam_gen.passive1[5][0],
  },
  passive2: {
    heal_: skillParam_gen.passive2[0][0],
    maxHeal_: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    dmgInc: 100,
    maxDmgInc: 3500,
  },
  constellation2: {
    shield: skillParam_gen.constellation2[0],
    hydro_enemyRes_: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
  },
  constellation4: {
    durationInc: 3,
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
    maxCritRate_: skillParam_gen.constellation6[3],
    maxCritDMG_: skillParam_gen.constellation6[4],
  },
} as const

export const skillTierArr = range(1, 2)
export const [condSkillTierPath, condSkillTier] = cond(key, 'skillTier')
const skillTier = lookup(
  condSkillTier,
  objKeyMap(skillTierArr, (tier) => constant(tier)),
  naught
)
export const skillTier_skill_dmg_ = prod(percent(dm.skill.tier_dmg), skillTier)
export const skillTier_heal_ = {
  premod: { heal_: prod(percent(dm.skill.tier_heal), skillTier) },
}

export const [condA1BedrestPath, condA1Bedrest] = cond(key, 'a1BedRest')
export const a1Bedrest_hydro_dmg_ = greaterEq(
  input.asc,
  1,
  equal(condA1Bedrest, 'on', dm.passive1.hydro_dmg_)
)

export const [condA1ConvaPath, condA1Conva] = cond(key, 'a1Conva')
const convaAdjustedHp = max(0, sum(input.total.hp, -dm.passive1.hpThresh))
const convaMaxDmgInc = threshold(
  input.constellation,
  1,
  dm.constellation1.maxDmgInc,
  dm.passive1.maxDmgInc
)
const convaDmgInc = threshold(
  input.constellation,
  1,
  dm.constellation1.dmgInc / 1000,
  dm.passive1.dmgInc / 1000
)
export const a1Conva_skill_dmgInc = greaterEq(
  input.asc,
  1,
  equal(
    condA1Conva,
    'on',
    min(convaMaxDmgInc, prod(convaAdjustedHp, convaDmgInc))
  )
)

export const a4TeamBondArr = range(1000, 10000, 1000)
export const [condA4TeamBondPath, condA4TeamBond] = cond(key, 'a4TeamBond')
const a4TeamBond = lookup(
  condA4TeamBond,
  objKeyMap(a4TeamBondArr, (bond) => constant(bond)),
  naught
)
export const a4TeamBond_heal_ = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.heal_ / 1000), a4TeamBond)
)

const c2Shield = shieldNode('hp', percent(dm.constellation2.shield), 0)

export const [condC2AfterHitPath, condC2AfterHit] = cond(key, 'c2AfterHit')
export const c2AfterHit_hydro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(condC2AfterHit, 'on', -dm.constellation2.hydro_enemyRes_)
)

export const [condC6AfterHealPath, condC6AfterHeal] = cond(key, 'c6AfterHeal')
const c6AdjustedHp = prod(input.total.hp, 1 / 1000)
export const c6AfterHeal_burst_critRate_ = greaterEq(
  input.constellation,
  6,
  equal(
    condC6AfterHeal,
    'on',
    min(
      prod(c6AdjustedHp, percent(dm.constellation6.critRate_)),
      percent(dm.constellation6.maxCritRate_)
    )
  )
)
export const c6AfterHeal_burst_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condC6AfterHeal,
    'on',
    min(
      prod(c6AdjustedHp, percent(dm.constellation6.critDMG_)),
      percent(dm.constellation6.maxCritDMG_)
    )
  )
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
    bubble: dmgNode('atk', dm.charged.bubble, 'charged', {
      hit: { ele: constant(ele) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('hp', dm.skill.dmg, 'skill'),
    teammateHeal: healNodeTalent(
      'hp',
      dm.skill.teammateHealMult,
      dm.skill.teammateHealFlat,
      'skill',
      skillTier_heal_
    ),
    selfHeal: healNode('hp', dm.skill.selfHealMult, 0),
    bladeDmg: dmgNode('hp', dm.skill.bladeDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
    a1Conva_skill_dmgInc,
  },
  burst: {
    spoutDmg: dmgNode('hp', dm.burst.spoutDmg, 'burst'),
  },
  constellation2: {
    shield: greaterEq(input.constellation, 2, c2Shield),
    hydroShield: greaterEq(
      input.constellation,
      2,
      shieldElement('hydro', c2Shield)
    ),
  },
  constellation6: {
    c6AfterHeal_burst_critRate_,
    c6AfterHeal_burst_critDMG_,
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    hydro_dmg_: a1Bedrest_hydro_dmg_,
    skill_dmg_: skillTier_skill_dmg_,
    heal_: a4TeamBond_heal_,
    burst_critRate_: c6AfterHeal_burst_critRate_,
    burst_critDMG_: c6AfterHeal_burst_critDMG_,
  },
  teamBuff: {
    premod: {
      skill_dmgInc: a1Conva_skill_dmgInc,
      hydro_enemyRes_: c2AfterHit_hydro_enemyRes_,
    },
  },
})
