import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Ifa' satisfies CharacterKey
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
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    tonicDmg: skillParam_gen.skill[s++],
    tonicHealPercent: skillParam_gen.skill[s++],
    tonicHealFlat: skillParam_gen.skill[s++],
    nsLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    markDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    nsConsumed: skillParam_gen.passive1[0][0],
    essentialsGained: skillParam_gen.passive1[1][0],
    maxEssentials: skillParam_gen.passive1[2][0],
    reaction_dmg_perEssential: skillParam_gen.passive1[3][0],
    lunarcharged_dmg_perEssential: 0.002,
    stellarswirl_dmg_perEssential: skillParam_gen.passive1[4][0],
  },
  passive2: {
    eleMas: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    nsThreshold: skillParam_gen.constellation2[0],
    addlEssentials: skillParam_gen.constellation2[1],
    essentialsLimitInc: skillParam_gen.constellation2[2],
  },
  constellation4: {
    eleMas: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    nsConsumption: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1EssentialsPath, condA1Essentials] = cond(
  key,
  'a1Essentials'
)
const a1Essentials = lookup(
  condA1Essentials,
  objKeyMap(
    range(1, dm.passive1.maxEssentials + dm.constellation2.essentialsLimitInc),
    (ess) =>
      ess > dm.passive1.maxEssentials
        ? greaterEq(input.constellation, 2, constant(ess))
        : constant(ess)
  ),
  naught
)
export const a1Essentials_swirl_dmg_ = greaterEq(
  input.asc,
  1,
  prod(percent(dm.passive1.reaction_dmg_perEssential), a1Essentials)
)
export const a1Essentials_electrocharged_dmg_ = { ...a1Essentials_swirl_dmg_ }
export const a1Essentials_lunarcharged_dmg_ = greaterEq(
  input.asc,
  1,
  prod(percent(dm.passive1.lunarcharged_dmg_perEssential), a1Essentials)
)
export const a1Essentials_stellarswirl_dmg_ = greaterEq(
  input.asc,
  1,
  prod(percent(dm.passive1.stellarswirl_dmg_perEssential), a1Essentials)
)

export const [condA4NsBurstPath, condA4NsBurst] = cond(key, 'a4NsBurst')
export const a4NsBurst_eleMas = greaterEq(
  input.asc,
  4,
  equal(condA4NsBurst, 'on', dm.passive2.eleMas),
  { path: 'eleMas' }
)

export const [condC4AfterBurstPath, condC4AfterBurst] = cond(
  key,
  'c4AfterBurst'
)
export const c4AfterBurst_eleMas = greaterEq(
  input.constellation,
  4,
  equal(condC4AfterBurst, 'on', dm.constellation4.eleMas),
  { path: 'eleMas' }
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    tonicDmg: dmgNode(
      'atk',
      dm.skill.tonicDmg,
      'normal',
      undefined,
      undefined,
      'skill'
    ),
    tonicHeal: healNodeTalent(
      'eleMas',
      dm.skill.tonicHealPercent,
      dm.skill.tonicHealFlat,
      'skill'
    ),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    ...objKeyMap(absorbableEle, (ele) =>
      dmgNode('atk', dm.burst.markDmg, 'burst', { hit: { ele: constant(ele) } })
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'normal'
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC5,
    skillBoost: nodeC3,
    eleMas: sum(a4NsBurst_eleMas, c4AfterBurst_eleMas),
  },
  teamBuff: {
    premod: {
      swirl_dmg_: a1Essentials_swirl_dmg_,
      electrocharged_dmg_: a1Essentials_electrocharged_dmg_,
      lunarcharged_dmg_: a1Essentials_lunarcharged_dmg_,
      stellarswirl_dmg_: a1Essentials_stellarswirl_dmg_,
    },
  },
})
