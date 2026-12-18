import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Qingping' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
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
  skill: {
    dmg: skillParam_gen.skill[s++],
    // Capture (提子) DMG
    captureDmg: skillParam_gen.skill[s++],
    // Black Stone: the Capture's extra DMG, as a share of ATK
    blackStoneDmg: skillParam_gen.skill[s++],
    activeInterval: skillParam_gen.skill[s++][0],
    offFieldInterval: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    whiteStones: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    all_dmg_: skillParam_gen.passive1[0][0],
    critRate_: skillParam_gen.passive1[1][0],
    enerRech_: skillParam_gen.passive1[2][0],
  },
  passive2: {
    captureAtk: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    durationExt: skillParam_gen.constellation1[0],
    interval: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmg_: skillParam_gen.constellation2[0],
  },
  constellation4: {
    energy: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    bonus: skillParam_gen.constellation6[0],
  },
} as const

// Numbers only in the texts: White Stones per Capture (glossary), Subtle Foresight's stacks (4, 6
// with Accord), Grand Accord's 75% share, C2's 3 stacks
export const stonesPerCapture = 4
export const a1MaxStacks = 4
export const a1AccordMaxStacks = 6
export const grandAccordShare = 0.75
export const c2MaxStacks = 3

export const en = enlightened(key, 'yin')

export const a1Types = ['all_dmg_', 'critRate_', 'enerRech_'] as const
export type A1Type = (typeof a1Types)[number]
/** Subtle Foresight's conditional per buff type (its stacks) */
export const a1Conds = {
  all_dmg_: cond(key, 'a1DmgStacks'),
  critRate_: cond(key, 'a1CritRateStacks'),
  enerRech_: cond(key, 'a1EnerRechStacks'),
} as const
export const a1StackArr = range(1, a1AccordMaxStacks)
/** White Stones dropped on the board for the averaged A1 buff (one third of a stack per stone) */
export const a1AvgArr = range(1, a1AccordMaxStacks * a1Types.length)
export const [condA1AvgPath, condA1Avg] = cond(key, 'a1Avg')
/** The most stacks of each type: 6 with Accord */
export const a1MaxStacksNode = sum(
  a1MaxStacks,
  equal(en.accord, 1, a1AccordMaxStacks - a1MaxStacks)
)
const a1Mult = sum(
  one,
  greaterEq(input.constellation, 6, dm.constellation6.bonus)
)
const a1Value = (type: A1Type) =>
  greaterEq(
    input.asc,
    1,
    prod(
      min(
        lookup(
          condA1Avg,
          objKeyMap(a1AvgArr, (n) => constant(n / a1Types.length)),
          lookup(
            a1Conds[type][1],
            objKeyMap(a1StackArr, (n) => constant(n)),
            naught
          )
        ),
        a1MaxStacksNode
      ),
      percent(dm.passive1[type]),
      a1Mult
    )
  )
export const a1Buffs = objKeyMap(a1Types, (type) =>
  infoMut(a1Value(type), { path: type })
)
// Grand Accord: the other Enlightened members get 75% of her Subtle Foresight buffs
export const a1GrandAccordDisp = objKeyMap(a1Types, (type) =>
  infoMut(
    equal(
      en.isEnlightened,
      1,
      equal(en.grandAccord, 1, prod(percent(grandAccordShare), a1Value(type)))
    ),
    { path: type, isTeamBuff: true }
  )
)
const a1GrandAccord = objKeyMap(a1Types, (type) =>
  unequal(
    target.charKey,
    input.charKey,
    targetEnlightened(a1GrandAccordDisp[type])
  )
)

export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
export const c2StackArr = range(1, c2MaxStacks)
/** C2: +25% per stack on her Captures only (game files: an opponent's be-hit bonus for the Capture tag) */
export const c2Capture_dmg_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2Stacks,
    objKeyMap(c2StackArr, (n) => percent(dm.constellation2.dmg_ * n)),
    naught
  ),
  { unit: '%' }
)

export const blackStone_dmgInc = prod(
  subscript(input.total.skillIndex, dm.skill.blackStoneDmg, { unit: '%' }),
  input.total.atk
)
export const a4_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.captureAtk), input.total.atk)
)
export const burstWhiteStones = subscript(
  input.total.burstIndex,
  dm.burst.whiteStones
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
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    captureDmg: dmgNode('atk', dm.skill.captureDmg, 'skill', {
      premod: { all_dmg_: c2Capture_dmg_ },
    }),
    captureBlackDmg: dmgNode('atk', dm.skill.captureDmg, 'skill', {
      premod: { skill_dmgInc: blackStone_dmgInc, all_dmg_: c2Capture_dmg_ },
    }),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  // Wake-Up Call: the first Capture after her Burst
  passive2: {
    captureDmg: dmgNode('atk', dm.skill.captureDmg, 'skill', {
      premod: { skill_dmgInc: a4_dmgInc, all_dmg_: c2Capture_dmg_ },
    }),
    captureBlackDmg: dmgNode('atk', dm.skill.captureDmg, 'skill', {
      premod: {
        skill_dmgInc: sum(blackStone_dmgInc, a4_dmgInc),
        all_dmg_: c2Capture_dmg_,
      },
    }),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    all_dmg_: a1Buffs.all_dmg_,
    critRate_: a1Buffs.critRate_,
    enerRech_: a1Buffs.enerRech_,
  },
  teamBuff: {
    premod: {
      all_dmg_: a1GrandAccord.all_dmg_,
      critRate_: a1GrandAccord.critRate_,
      enerRech_: a1GrandAccord.enerRech_,
    },
  },
  flags: en.flags,
})
