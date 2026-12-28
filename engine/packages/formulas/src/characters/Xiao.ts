import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'
import { enlightened } from './enlightened'

export const key = 'Xiao' satisfies CharacterKey
export const en = enlightened(key, 'yang')
const elementKey = 'anemo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], // 1
      skillParam_gen.auto[2], // 2
      skillParam_gen.auto[3], // 3
      skillParam_gen.auto[4], // 4
      skillParam_gen.auto[6], // 5
      skillParam_gen.auto[7], // 6
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[8], // 1
    stamina: skillParam_gen.auto[9][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[10],
    low: skillParam_gen.auto[11],
    high: skillParam_gen.auto[12],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmgBonus: skillParam_gen.burst[b++],
    drain: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmgBonus: skillParam_gen.passive1[0][0],
    hitCd: skillParam_gen.passive1[1][0],
    maxDmg_: 0.25,
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    skillDmgBonus: skillParam_gen.passive2[1][0],
    maxStacks: skillParam_gen.passive2[2][0],
    skillMult: skillParam_gen.passive2[3][0],
  },
  passive3: {
    staminaClimbingDec_: 0.2,
  },
  // Enlightenment: Lazuli (no params in the game data: the numbers of its text)
  lockedPassive: {
    impactMult: 1.2,
    featheredDmg: 4.5,
    featheredDuration: 12,
    featheredStacks: 3,
    grandAccordEnergy: 50,
  },
  constellation1: {
    energy: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
    atk_: skillParam_gen.constellation1[2],
    atkDuration: skillParam_gen.constellation1[3],
  },
  constellation2: {
    enerRech_: skillParam_gen.constellation2[0],
    critDMG_: skillParam_gen.constellation2[1],
    maxStacks: skillParam_gen.constellation2[2],
    duration: skillParam_gen.constellation2[3],
  },
  constellation4: {
    hpThresh: skillParam_gen.constellation4[0],
    def_: skillParam_gen.constellation4[1],
    burstDmgRed_: skillParam_gen.constellation4[2],
    lowHpThresh: skillParam_gen.constellation4[3],
    lowHpDmgRed_: skillParam_gen.constellation4[4],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    featheredDmg: skillParam_gen.constellation6[1],
  },
} as const

/** Enlightened A4: Lemniscatic Wind Cycling deals 180% of its original DMG */
const skillMult = compareEq(
  en.isEnlightened,
  1,
  threshold(input.asc, 4, dm.passive2.skillMult, 1),
  1
)
/** Accord: the ground impact of his plunges deals 120% of its original DMG */
const impactMult = compareEq(en.accord, 1, dm.lockedPassive.impactMult, 1)
const plunges = plungingDmgNodes('atk', dm.plunging)
const impacts = plungingDmgNodes('atk', dm.plunging, {}, impactMult)
/** Accord: Feathered Fight's AoE Anemo DMG, considered Plunging Attack DMG */
const featheredDmg = (mult: number) =>
  equal(
    en.accord,
    1,
    customDmgNode(
      prod(percent(mult), input.total.atk),
      'plunging_impact',
      hitEle.anemo
    )
  )

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
  },
  plunging: { dmg: plunges.dmg, low: impacts.low, high: impacts.high },
  skill: {
    press: dmgNode('atk', dm.skill.press, 'skill', {}, skillMult),
  },
  lockedPassive: {
    featheredDmg: featheredDmg(dm.lockedPassive.featheredDmg),
  },
  // (C6's hit per Feathered Fight stack consumed, instead of the stack's 450%: game files; Plunging
  // DMG like the stack's)
  constellation6: {
    featheredDmg: greaterEq(
      input.constellation,
      6,
      featheredDmg(dm.constellation6.featheredDmg)
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const [condInBurstPath, condInBurst] = cond(key, 'inBurst')
const auto_dmg_ = subscript(input.total.burstIndex, dm.burst.dmgBonus, {
  unit: '%',
})
export const normal_dmg_ = equal('inBurst', condInBurst, auto_dmg_, {
  unit: '%',
})
export const charged_dmg_ = { ...normal_dmg_ }
export const plunging_dmg_ = { ...normal_dmg_ }
const infusion = equalStr('inBurst', condInBurst, elementKey)

export const [condA1BurstStackPath, condA1BurstStack] = cond(
  key,
  'a1BurstStack'
)
export const a1BurstStackArr = range(0, 4)
// Enlightened: his plunge and Skill hits in Bane of All Evil add 5% more (once every 0.1 s), within
// the same 25% cap
export const [condA1HitStackPath, condA1HitStack] = cond(key, 'a1HitStack')
export const a1HitStackArr = range(1, 4)
export const all_dmg_ = greaterEq(
  input.asc,
  1,
  equal(
    'inBurst',
    condInBurst,
    min(
      sum(
        lookup(
          condA1BurstStack,
          Object.fromEntries(
            a1BurstStackArr.map((i) => [i, prod(dm.passive1.dmgBonus, i + 1)])
          ),
          naught
        ),
        equal(
          en.isEnlightened,
          1,
          lookup(
            condA1HitStack,
            Object.fromEntries(
              a1HitStackArr.map((i) => [i, prod(dm.passive1.dmgBonus, i)])
            ),
            naught
          )
        )
      ),
      percent(dm.passive1.maxDmg_)
    )
  )
)

export const [condA4SkillStackPath, condA4SkillStack] = cond(
  key,
  'a4SkillStack'
)
export const a4SkillStackArr = range(1, dm.passive2.maxStacks)
export const skill_dmg_ = greaterEq(
  input.asc,
  4,
  lookup(
    condA4SkillStack,
    Object.fromEntries(
      a4SkillStackArr.map((i) => [i, prod(dm.passive2.skillDmgBonus, i)])
    ),
    naught
  )
)
/** Enlightened C1, Accord: ATK +50% for 10 s after he gains Feathered Fight */
export const [condC1FeatheredPath, condC1Feathered] = cond(key, 'c1Feathered')
export const c1_atk_ = greaterEq(
  input.constellation,
  1,
  equal(
    en.accord,
    1,
    equal(condC1Feathered, 'on', percent(dm.constellation1.atk_))
  )
)
export const [condC2OffFieldPath, condC2OffField] = cond(key, 'offField')
export const c2_enerRech_ = greaterEq(
  input.constellation,
  2,
  equal(condC2OffField, 'on', dm.constellation2.enerRech_)
)

export const [condC4BelowHPPath, condC4BelowHP] = cond(key, 'c4BelowHP')
export const c4BelowHP_def_ = greaterEq(
  input.constellation,
  4,
  equal('c4BelowHP', condC4BelowHP, dm.constellation4.def_)
)

/** Enlightened C2: each time he loses HP on the field, +40% CRIT DMG for 15 s (3 stacks) */
export const [condC2CritStackPath, condC2CritStack] = cond(key, 'c2CritStack')
export const c2CritStackArr = range(1, dm.constellation2.maxStacks)
export const c2_critDMG_ = greaterEq(
  input.constellation,
  2,
  equal(
    en.isEnlightened,
    1,
    lookup(
      condC2CritStack,
      Object.fromEntries(
        c2CritStackArr.map((i) => [i, percent(dm.constellation2.critDMG_ * i)])
      ),
      naught
    )
  )
)

/** Enlightened C4: 50% less DMG taken in Bane of All Evil, 20% less again below 50% HP */
export const c4_dmgRed_ = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      en.isEnlightened,
      1,
      equal(
        'inBurst',
        condInBurst,
        sum(
          percent(dm.constellation4.burstDmgRed_),
          equal(
            'c4BelowHP',
            condC4BelowHP,
            percent(dm.constellation4.lowHpDmgRed_)
          )
        )
      )
    )
  ),
  { path: 'dmgRed_' }
)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    normal_dmg_,
    charged_dmg_,
    plunging_dmg_,
    all_dmg_,
    skill_dmg_,
    atk_: c1_atk_,
    enerRech_: c2_enerRech_,
    def_: c4BelowHP_def_,
    critDMG_: c2_critDMG_,
    dmgRed_: c4_dmgRed_,
  },
  infusion: {
    nonOverridableSelf: infusion,
  },
  flags: en.flags,
})
