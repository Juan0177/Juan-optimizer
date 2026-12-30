import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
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
  plungingDmgNodes,
} from './dataUtil'
import { enlightened } from './enlightened'

export const key = 'Yelan' satisfies CharacterKey
export const en = enlightened(key, 'yin')
const elementKey = 'hydro' satisfies ElementKey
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
      skillParam_gen.auto[a++], // 4x3
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
    barb: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    resetChance: skillParam_gen.skill[s++][0],
    maxDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressDmg: skillParam_gen.burst[b++],
    throwDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    hp_Arr: [0, ...skillParam_gen.passive1.map(([a]) => a)],
  },
  passive2: {
    baseDmg_: skillParam_gen.passive2[0][0],
    stackDmg_: skillParam_gen.passive2[1][0],
    maxDmg_: skillParam_gen.passive2[2][0],
    maxStacks: 14,
    offField: skillParam_gen.passive2[4][0],
  },
  lockedPassive: {
    exquisiteBarbHp: 0.08,
    grandAccord_dmg_: 0.6,
    breakthroughDelay: 4,
  },
  constellation1: {
    addlCharge: 1,
    eleMas: skillParam_gen.constellation1[0],
    eleMasDuration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    arrowDmg_: skillParam_gen.constellation2[0],
    cd: skillParam_gen.constellation2[1],
    a4MaxStacks: skillParam_gen.constellation2[2],
    a4Dmg_: skillParam_gen.constellation2[3],
  },
  constellation4: {
    bonusHp_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    maxHp_: skillParam_gen.constellation4[2],
    maxStacks: 4,
    enlightenedHp_: skillParam_gen.constellation4[3],
  },
  constellation6: {
    charges: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    dmg_: skillParam_gen.constellation6[2],
    barbCritDMG_: skillParam_gen.constellation6[3],
  },
}

export const a1_hp_ = greaterEq(
  input.asc,
  1,
  subscript(tally.ele, dm.passive1.hp_Arr)
)

/** C2 Accord: each Breakthrough / Exquisite Breakthrough Barb hit raises A4's bonus and cap by 4% */
export const [condC2A4StacksPath, condC2A4Stacks] = cond(key, 'c2A4Stacks')
export const c2A4Stacks = range(1, dm.constellation2.a4MaxStacks)
export const c2A4Dmg_ = greaterEq(
  input.constellation,
  2,
  equal(
    en.accord,
    1,
    lookup(
      condC2A4Stacks,
      Object.fromEntries(
        c2A4Stacks.map((n) => [n, prod(n, percent(dm.constellation2.a4Dmg_))])
      ),
      naught
    )
  )
)

export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
export const a4Stacks = range(0, dm.passive2.maxStacks)
export const a4Dmg_Disp = greaterEq(
  input.asc,
  4,
  lookup(
    condA4Stacks,
    Object.fromEntries(
      a4Stacks.map((stacks) => [
        stacks,
        sum(
          percent(dm.passive2.baseDmg_),
          prod(stacks, percent(dm.passive2.stackDmg_)),
          c2A4Dmg_
        ),
      ])
    ),
    naught
  )
)
/** Accord: off-field members get 60% of it */
export const a4OffFieldDmg_Disp = equal(
  en.accord,
  1,
  prod(percent(dm.passive2.offField), a4Dmg_Disp)
)
const a4Dmg = sum(
  equal(target.charKey, input.activeCharKey, a4Dmg_Disp),
  unequal(target.charKey, input.activeCharKey, a4OffFieldDmg_Disp)
)

export const [condC1EmPath, condC1Em] = cond(key, 'c1Em')
export const c1Em = greaterEq(
  input.constellation,
  1,
  equal(en.isEnlightened, 1, equal(condC1Em, 'on', dm.constellation1.eleMas))
)

export const [condC4StacksPath, condC4Stacks] = cond(key, 'c4Stacks')
export const c4Stacks = range(1, dm.constellation4.maxStacks)
export const c4Hp_ = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4Stacks,
    Object.fromEntries(
      c4Stacks.map((stacks) => [
        stacks,
        prod(
          stacks,
          sum(
            percent(dm.constellation4.bonusHp_),
            equal(
              en.isEnlightened,
              1,
              percent(dm.constellation4.enlightenedHp_)
            )
          )
        ),
      ])
    ),
    naught
  )
)

export const grandAccordBarb_dmg_ = equal(
  en.isEnlightened,
  1,
  equal(en.grandAccord, 1, percent(dm.lockedPassive.grandAccord_dmg_)),
  { path: 'all_dmg_' }
)
export const c6Barb_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(en.accord, 1, percent(dm.constellation6.barbCritDMG_)),
  { path: 'critDMG_' }
)
const hitEle = { hit: { ele: constant(elementKey) } }
/** Breakthrough and Exquisite Breakthrough Barbs: Grand Accord's DMG, C6 Accord's CRIT DMG */
const barb = {
  ...hitEle,
  premod: { all_dmg_: grandAccordBarb_dmg_, critDMG_: c6Barb_critDMG_ },
}
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', hitEle),
    barb: dmgNode('hp', dm.charged.barb, 'charged', barb),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('hp', dm.skill.dmg, 'skill'),
  },
  burst: {
    pressDmg: dmgNode('hp', dm.burst.pressDmg, 'burst'),
    throwDmg: dmgNode('hp', dm.burst.throwDmg, 'burst'),
  },
  constellation2: {
    arrowDmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.arrowDmg_), input.total.hp),
        'burst',
        // Accord: it is an Exquisite Breakthrough Barb
        {
          ...hitEle,
          premod: {
            all_dmg_: equal(en.accord, 1, grandAccordBarb_dmg_),
            critDMG_: c6Barb_critDMG_,
          },
        }
      )
    ),
  },
  lockedPassive: {
    exquisiteBarb: equal(
      en.accord,
      1,
      customDmgNode(
        prod(percent(dm.lockedPassive.exquisiteBarbHp), input.total.hp),
        'burst',
        barb
      )
    ),
  },
  constellation6: {
    barbDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(
          subscript(input.total.autoIndex, dm.charged.barb, { unit: '%' }),
          percent(dm.constellation6.dmg_),
          input.total.hp
        ),
        'charged',
        barb
      )
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    hp_: a1_hp_,
  },
  teamBuff: {
    premod: {
      all_dmg_: a4Dmg,
      hp_: c4Hp_,
      eleMas: c1Em,
    },
  },
  flags: en.flags,
})
