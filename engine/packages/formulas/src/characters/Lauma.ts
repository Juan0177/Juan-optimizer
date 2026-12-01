import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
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
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Lauma' satisfies CharacterKey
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
    spiritMoveStam: skillParam_gen.auto[a++][0],
    spiritJumpStam: skillParam_gen.auto[a++][0],
    spiritDuration: skillParam_gen.auto[a++][0],
    spiritCd: skillParam_gen.auto[a++][0],
    spiritcallCost: skillParam_gen.auto[a++][0],
    dmg: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    pressDmg: skillParam_gen.skill[s++],
    hold1Dmg: skillParam_gen.skill[s++],
    hold2Dmg: skillParam_gen.skill[s++],
    frostgroveAtkDmg: skillParam_gen.skill[s++],
    frostgroveEleMasDmg: skillParam_gen.skill[s++],
    frostgroveDuration: skillParam_gen.skill[s++][0],
    moonDuration: skillParam_gen.skill[s++][0],
    res_: skillParam_gen.skill[s++].map((v) => -v),
    resDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    stacksGained: skillParam_gen.burst[b++][0],
    moonToPale: skillParam_gen.burst[b++][0],
    bloomDmgInc: skillParam_gen.burst[b++],
    lunarBloomDmgInc: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    bloom_critRate_: skillParam_gen.passive1[0][0],
    bloom_critDMG_: skillParam_gen.passive1[1][0],
    lunarBloom_critRate_: skillParam_gen.passive1[2][0],
    lunarBloom_critDMG_: skillParam_gen.passive1[3][0],
    duration: skillParam_gen.passive1[4][0],
  },
  passive2: {
    skill_dmg_: skillParam_gen.passive2[0][0],
    max_skill_dmg_: skillParam_gen.passive2[1][0],
    charged_cdRed_: skillParam_gen.passive2[2][0],
    max_charged_cdRed_: skillParam_gen.passive2[3][0],
  },
  passive3: {
    base_lunarBloom_dmg_: skillParam_gen.passive3![0][0],
    maxBase_lunarBloom_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    duration: skillParam_gen.constellation1[0],
    heal_: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
    spiritStam_red_: skillParam_gen.constellation1[3],
    spiritDuration_inc: skillParam_gen.constellation1[4],
  },
  constellation2: {
    bloom_dmgInc: skillParam_gen.constellation2[0],
    lunarBloom_dmgInc: skillParam_gen.constellation2[1],
    lunarBloom_dmg_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    dmg1: skillParam_gen.constellation6[0],
    paleStacks: skillParam_gen.constellation6[1],
    paleDurationRefresh: skillParam_gen.constellation6[2],
    triggerQuota: skillParam_gen.constellation6[3],
    dmg2: skillParam_gen.constellation6[4],
    lunarBloom_specialMult_: skillParam_gen.constellation6[5],
  },
} as const

export const [condSkillVerdantDewPath, condSkillVerdantDew] = cond(
  key,
  'skillVerdantDew'
)
export const skillVerdantDewArr = range(1, 3)
const skillVerdantDew = lookup(
  condSkillVerdantDew,
  objKeyMap(skillVerdantDewArr, (dew) => constant(dew)),
  naught
)

export const [condSkillAfterHitPath, condSkillAfterHit] = cond(
  key,
  'skillAfterHit'
)
export const skillAfterHit_dendro_res_ = equal(
  condSkillAfterHit,
  'on',
  subscript(input.total.skillIndex, dm.skill.res_, { unit: '%' })
)
export const skillAfterHit_hydro_res_ = { ...skillAfterHit_dendro_res_ }

export const [condBurstPaleHymnPath, condBurstPaleHymn] = cond(
  key,
  'burstPaleHymn'
)
export const burstPaleHymn_bloom_dmgInc = equal(
  condBurstPaleHymn,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.bloomDmgInc, { unit: '%' }),
    input.total.eleMas
  )
)
export const burstPaleHymn_hyperbloom_dmgInc = infoMut(
  { ...burstPaleHymn_bloom_dmgInc },
  { isTeamBuff: true, path: 'hyperbloom_dmgInc' }
)
export const burstPaleHymn_burgeon_dmgInc = infoMut(
  { ...burstPaleHymn_bloom_dmgInc },
  { isTeamBuff: true, path: 'burgeon_dmgInc' }
)
const burstPaleHymn_lunarbloom_dmgInc_val = prod(
  subscript(input.total.burstIndex, dm.burst.lunarBloomDmgInc, { unit: '%' }),
  input.total.eleMas
)
export const burstPaleHymn_lunarbloom_dmgInc = infoMut(
  equal(condBurstPaleHymn, 'on', burstPaleHymn_lunarbloom_dmgInc_val),
  { isTeamBuff: true, path: 'lunarbloom_dmgInc' }
)

export const [condA1AfterSkillPath, condA1AfterSkill] = cond(
  key,
  'a1AfterSkill'
)
export const a1AfterSkill_bloom_critRate_ = greaterEq(
  input.asc,
  1,
  equal(
    tally.moonsign,
    1,
    equal(condA1AfterSkill, 'on', percent(dm.passive1.bloom_critRate_))
  )
)
export const a1AfterSkill_hyperbloom_critRate_ = {
  ...a1AfterSkill_bloom_critRate_,
}
export const a1AfterSkill_burgeon_critRate_ = {
  ...a1AfterSkill_bloom_critRate_,
}

const bloomRelatedCdNonstackWrite = greaterEqStr(
  input.asc,
  1,
  equalStr(tally.moonsign, 1, equalStr(condA1AfterSkill, 'on', key))
)
export const [
  a1AfterSkill_bloom_critDMG_,
  a1AfterSkill_bloom_critDMG_inactive,
] = nonStackBuff(
  'bloomcd',
  'bloom_critDMG_',
  percent(dm.passive1.bloom_critDMG_)
)
export const [
  a1AfterSkill_hyperbloom_critDMG_,
  a1AfterSkill_hyperbloom_critDMG_inactive,
] = nonStackBuff(
  'bloomcd',
  'hyperbloom_critDMG_',
  percent(dm.passive1.bloom_critDMG_)
)
export const [
  a1AfterSkill_burgeon_critDMG_,
  a1AfterSkill_burgeon_critDMG_inactive,
] = nonStackBuff(
  'bloomcd',
  'burgeon_critDMG_',
  percent(dm.passive1.bloom_critDMG_)
)

export const a1AfterSkill_lunarBloom_critRate_ = greaterEq(
  input.asc,
  1,
  greaterEq(
    tally.moonsign,
    2,
    equal(condA1AfterSkill, 'on', percent(dm.passive1.lunarBloom_critRate_))
  )
)
export const a1AfterSkill_lunarBloom_critDMG_ = greaterEq(
  input.asc,
  1,
  greaterEq(
    tally.moonsign,
    2,
    equal(condA1AfterSkill, 'on', percent(dm.passive1.lunarBloom_critDMG_))
  )
)

export const a4_skill_dmg_ = greaterEq(
  input.asc,
  4,
  min(
    prod(percent(dm.passive2.skill_dmg_), input.total.eleMas),
    percent(dm.passive2.max_skill_dmg_)
  )
)

export const a0_lunarbloom_baseDmg_ = min(
  prod(percent(dm.passive3.base_lunarBloom_dmg_), input.total.eleMas),
  percent(dm.passive3.maxBase_lunarBloom_dmg_)
)

export const c2PaleHymn_bloom_dmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    condBurstPaleHymn,
    'on',
    prod(percent(dm.constellation2.bloom_dmgInc), input.total.eleMas)
  )
)
export const c2PaleHymn_hyperbloom_dmgInc = infoMut(
  { ...c2PaleHymn_bloom_dmgInc },
  { isTeamBuff: true, path: 'hyperbloom_dmgInc' }
)
export const c2PaleHymn_burgeon_dmgInc = infoMut(
  { ...c2PaleHymn_bloom_dmgInc },
  { isTeamBuff: true, path: 'burgeon_dmgInc' }
)
const c2PaleHymn_lunarbloom_dmgInc_val = greaterEq(
  input.constellation,
  2,
  prod(percent(dm.constellation2.lunarBloom_dmgInc), input.total.eleMas)
)
export const c2PaleHymn_lunarbloom_dmgInc = infoMut(
  equal(condBurstPaleHymn, 'on', c2PaleHymn_lunarbloom_dmgInc_val),
  { isTeamBuff: true, path: 'lunarbloom_dmgInc' }
)
export const c2Ascendant_lunarbloom_dmg_ = greaterEq(
  input.constellation,
  2,
  greaterEq(tally.moonsign, 2, percent(dm.constellation2.lunarBloom_dmg_))
)

export const c6Ascendant_lunarbloom_specialDmg_ = greaterEq(
  input.constellation,
  6,
  greaterEq(
    tally.moonsign,
    2,
    percent(dm.constellation6.lunarBloom_specialMult_)
  )
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pressDmg: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    hold1Dmg: dmgNode('atk', dm.skill.hold1Dmg, 'skill'),
    hold2Dmg: lunarDmgNode(
      prod(
        skillVerdantDew,
        subscript(input.total.skillIndex, dm.skill.hold2Dmg, { unit: '%' })
      ),
      'eleMas',
      'lunarbloom'
    ),
    frostgroveDmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.frostgroveAtkDmg, dm.skill.frostgroveEleMasDmg],
      'skill'
    ),
  },
  burst: {
    burstPaleHymn_bloom_dmgInc,
    burstPaleHymn_hyperbloom_dmgInc,
    burstPaleHymn_burgeon_dmgInc,
    burstPaleHymn_lunarbloom_dmgInc,
  },
  passive2: {
    a4_skill_dmg_,
  },
  constellation1: {
    heal: greaterEq(
      input.constellation,
      1,
      healNode('eleMas', percent(dm.constellation1.heal_), 0)
    ),
  },
  constellation2: {
    c2PaleHymn_bloom_dmgInc,
    c2PaleHymn_hyperbloom_dmgInc,
    c2PaleHymn_burgeon_dmgInc,
    c2PaleHymn_lunarbloom_dmgInc,
  },
  constellation6: {
    dmg1: greaterEq(
      input.constellation,
      6,
      lunarDmgNode(percent(dm.constellation6.dmg1), 'eleMas', 'lunarbloom', {
        premod: {
          lunarbloom_dmgInc: unequal(
            condBurstPaleHymn,
            'on',
            sum(
              burstPaleHymn_lunarbloom_dmgInc_val,
              c2PaleHymn_lunarbloom_dmgInc_val
            )
          ),
        },
      })
    ),
    dmg2: greaterEq(
      input.constellation,
      6,
      lunarDmgNode(percent(dm.constellation6.dmg2), 'eleMas', 'lunarbloom')
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    skill_dmg_: a4_skill_dmg_,
  },
  teamBuff: {
    premod: {
      dendro_enemyRes_: skillAfterHit_dendro_res_,
      hydro_enemyRes_: skillAfterHit_hydro_res_,
      bloom_dmgInc: sum(burstPaleHymn_bloom_dmgInc, c2PaleHymn_bloom_dmgInc),
      hyperbloom_dmgInc: sum(
        burstPaleHymn_hyperbloom_dmgInc,
        c2PaleHymn_hyperbloom_dmgInc
      ),
      burgeon_dmgInc: sum(
        burstPaleHymn_burgeon_dmgInc,
        c2PaleHymn_burgeon_dmgInc
      ),
      lunarbloom_dmgInc: sum(
        burstPaleHymn_lunarbloom_dmgInc,
        c2PaleHymn_lunarbloom_dmgInc
      ),
      bloom_critRate_: a1AfterSkill_bloom_critRate_,
      bloom_critDMG_: a1AfterSkill_bloom_critDMG_,
      hyperbloom_critRate_: a1AfterSkill_hyperbloom_critRate_,
      hyperbloom_critDMG_: a1AfterSkill_hyperbloom_critDMG_,
      burgeon_critRate_: a1AfterSkill_burgeon_critRate_,
      burgeon_critDMG_: a1AfterSkill_burgeon_critDMG_,
      lunarbloom_critRate_: a1AfterSkill_lunarBloom_critRate_,
      lunarbloom_critDMG_: a1AfterSkill_lunarBloom_critDMG_,
      lunarbloom_baseDmg_: a0_lunarbloom_baseDmg_,
      lunarbloom_dmg_: c2Ascendant_lunarbloom_dmg_,
      lunarbloom_specialDmg_: c6Ascendant_lunarbloom_specialDmg_,
    },
    nonStacking: {
      bloomcd: bloomRelatedCdNonstackWrite,
    },
  },
  flags: { isMoonsign: constant(1) },
})
infoMut(burstPaleHymn_bloom_dmgInc, { isTeamBuff: true, path: 'bloom_dmgInc' })
infoMut(c2PaleHymn_bloom_dmgInc, { isTeamBuff: true, path: 'bloom_dmgInc' })
