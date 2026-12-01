import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  one,
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Layla' satisfies CharacterKey
export const elementKey = 'cryo' satisfies ElementKey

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
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    starDmg: skillParam_gen.skill[s++],
    shieldHp_: skillParam_gen.skill[s++],
    shieldBase: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    slugDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    shield_: skillParam_gen.passive1[0][0],
    maxStacks: 4,
  },
  passive2: {
    starHpDmgInc: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    shield_: skillParam_gen.constellation1[0],
    partyShield_: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation4: {
    normalChargedDmgInc: skillParam_gen.constellation4[0],
    effectDuration: skillParam_gen.constellation4[1],
    removeAfter: skillParam_gen.constellation4[2],
  },
  constellation6: {
    starIntervalDec_: skillParam_gen.constellation6[0],
    starSlugDmg_: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1StacksPath, condA1Stacks] = cond(key, 'a1Stacks')
export const a1StacksArr = range(1, dm.passive1.maxStacks)
export const a1Shield_disp = greaterEq(
  input.asc,
  1,
  lookup(
    condA1Stacks,
    Object.fromEntries(
      a1StacksArr.map((stack) => [stack, prod(stack, dm.passive1.shield_)])
    ),
    naught
  ),
  { path: 'shield_', isTeamBuff: true }
)
const a1Shield_ = equal(input.activeCharKey, target.charKey, a1Shield_disp)

export const a4_starDmgInc = infoMut(
  greaterEq(
    input.asc,
    4,
    prod(percent(dm.passive2.starHpDmgInc), input.total.hp)
  ),
  { name: ct.ch('starDmgInc') }
)

export const [condC4ActivePath, condC4Active] = cond(key, 'c4Active')
export const c4_normal_dmgInc = greaterEq(
  input.constellation,
  4,
  equal(
    condC4Active,
    'on',
    prod(percent(dm.constellation4.normalChargedDmgInc), input.total.hp)
  )
)
export const c4_charged_dmgInc = { ...c4_normal_dmgInc }

export const c6_starDmg_ = greaterEq(
  input.constellation,
  6,
  percent(dm.constellation6.starSlugDmg_)
)
export const c6_slugDmg_ = { ...c6_starDmg_ }

const skillShield = prod(
  sum(
    one,
    infoMut(greaterEq(input.constellation, 1, dm.constellation1.shield_), {
      name: ct.ch('c1ShieldBonusKey_'),
      unit: '%',
    })
  ),
  shieldNodeTalent('hp', dm.skill.shieldHp_, dm.skill.shieldBase, 'skill')
)
const skillCryoShield = shieldElement('cryo', skillShield)
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    starDmg: dmgNode('atk', dm.skill.starDmg, 'skill', {
      premod: {
        skill_dmgInc: a4_starDmgInc,
        skill_dmg_: c6_starDmg_,
      },
    }),
    skillShield,
    skillCryoShield,
  },
  burst: {
    slugDmg: dmgNode('hp', dm.burst.slugDmg, 'burst', {
      premod: { burst_dmg_: c6_slugDmg_ },
    }),
  },
  constellation1: {
    partyShield: greaterEq(
      input.constellation,
      1,
      prod(percent(dm.constellation1.partyShield_), skillShield)
    ),
    partyCryoShield: greaterEq(
      input.constellation,
      1,
      prod(percent(dm.constellation1.partyShield_), skillCryoShield)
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
      shield_: a1Shield_,
      normal_dmgInc: c4_normal_dmgInc,
      charged_dmgInc: c4_charged_dmgInc,
    },
  },
})
infoMut(dmgFormulas.skill.skillCryoShield, { variant: elementKey })
infoMut(dmgFormulas.constellation1.partyCryoShield, { variant: elementKey })
