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
  subscript,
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
  healNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Escoffier' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3.1
      skillParam_gen.auto[++a], // 3.2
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
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    parfaitDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    bladeDmg: skillParam_gen.skill[s++],
    bladeInterval: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    healPercent: skillParam_gen.burst[b++],
    healFlat: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    heal: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    cryoRes_: [
      0,
      -skillParam_gen.passive2[0][0],
      -skillParam_gen.passive2[1][0],
      -skillParam_gen.passive2[2][0],
      -skillParam_gen.passive2[3][0],
    ],
    duration: skillParam_gen.passive2[4][0],
  },
  constellation1: {
    cryo_critDMG_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    duration: skillParam_gen.constellation2[0],
    dmgInc: skillParam_gen.constellation2[1],
    triggerQuota: skillParam_gen.constellation2[2],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[0],
    energyRestore: skillParam_gen.constellation4[1],
    triggerQuota: skillParam_gen.constellation4[2],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    cd: skillParam_gen.constellation6[1],
    triggerQuota: skillParam_gen.constellation6[2],
  },
} as const

export const [condA4SkillBurstHitPath, condA4SkillBurstHit] = cond(
  key,
  'a4SkillBurstHit'
)
export const hydroCryoTeammates = sum(tally.hydro, tally.cryo)
export const a4SkillBurstHit_cryo_enemyRes_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4SkillBurstHit,
    'on',
    subscript(hydroCryoTeammates, [...dm.passive2.cryoRes_])
  )
)
export const a4SkillBurstHit_hydro_enemyRes_ = {
  ...a4SkillBurstHit_cryo_enemyRes_,
}

export const [condC1AfterSkillBurstPath, condC1AfterSkillBurst] = cond(
  key,
  'c1AfterSkillBurst'
)
export const c1AfterSkillBurst_cryo_critDMG_ = greaterEq(
  input.constellation,
  1,
  greaterEq(
    input.asc,
    4,
    equal(
      hydroCryoTeammates,
      4,
      equal(condC1AfterSkillBurst, 'on', dm.constellation1.cryo_critDMG_)
    )
  )
)
// (game files: the C1 CRIT DMG also counts on Stellar Swirl's Anemo part)
export const c1AfterSkillBurst_stellarswirlAnemo_critDMG_ = infoMut(
  { ...c1AfterSkillBurst_cryo_critDMG_ },
  { path: 'stellarswirlAnemo_critDMG_' }
)

export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
export const c2Stacks_cryo_dmgIncDisp = greaterEq(
  input.constellation,
  2,
  equal(
    condC2Stacks,
    'on',
    prod(percent(dm.constellation2.dmgInc), input.total.atk)
  ),
  { path: 'cryo_dmgInc', isTeamBuff: true }
)
const c2Stacks_cryo_dmgInc = unequal(
  target.charKey,
  key,
  c2Stacks_cryo_dmgIncDisp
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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    parfaitDmg: dmgNode('atk', dm.skill.parfaitDmg, 'skill'),
    bladeDmg: dmgNode('atk', dm.skill.bladeDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    heal: healNodeTalent(
      'atk',
      dm.burst.healPercent,
      dm.burst.healFlat,
      'burst'
    ),
  },
  passive1: {
    heal: greaterEq(
      input.asc,
      1,
      healNode('atk', percent(dm.passive1.heal), 0)
    ),
  },
  constellation2: {
    c2Stacks_cryo_dmgInc,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'skill'
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
  },
  teamBuff: {
    premod: {
      cryo_enemyRes_: a4SkillBurstHit_cryo_enemyRes_,
      hydro_enemyRes_: a4SkillBurstHit_hydro_enemyRes_,
      cryo_critDMG_: c1AfterSkillBurst_cryo_critDMG_,
      stellarswirlAnemo_critDMG_: c1AfterSkillBurst_stellarswirlAnemo_critDMG_,
      cryo_dmgInc: c2Stacks_cryo_dmgInc,
    },
  },
})
