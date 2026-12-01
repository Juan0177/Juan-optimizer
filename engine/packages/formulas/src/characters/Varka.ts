import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  type Data,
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
  tally,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, condReadNode } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Varka' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2.2
      skillParam_gen.auto[a++], // 2.1
      skillParam_gen.auto[a++], // 3.2
      skillParam_gen.auto[a++], // 3.1
      skillParam_gen.auto[a++], // 4.1
      skillParam_gen.auto[a++], // 4.2
      skillParam_gen.auto[a++], // 5.1
      skillParam_gen.auto[a++], // 5.2
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    skillDuration: skillParam_gen.skill[s++][0],
    hitArr: [
      skillParam_gen.skill[s++], // 1 ele
      skillParam_gen.skill[s++], // 2.2 ele
      skillParam_gen.skill[s++], // 2.1
      skillParam_gen.skill[s++], // 3.2 ele
      skillParam_gen.skill[s++], // 3.1
      skillParam_gen.skill[s++], // 4.1 ele
      skillParam_gen.skill[s++], // 4.2
      skillParam_gen.skill[s++], // 5.1 ele
      skillParam_gen.skill[s++], // 5.2
    ],
    cDmg1: skillParam_gen.skill[s++], // ele
    cDmg2: skillParam_gen.skill[s++],
    fourWindDmg1: skillParam_gen.skill[s++], // ele
    fourWindDmg2: skillParam_gen.skill[s++],
    azureDmg1: skillParam_gen.skill[s++], // ele
    azureDmg2: skillParam_gen.skill[s++],
    fourWindCd: skillParam_gen.skill[s++][0],
    skillPressCd: skillParam_gen.skill[s++][0],
    skillHoldCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg1: skillParam_gen.burst[b++],
    dmg2: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    atkFactor: 1000,
    anemo_dmg_: skillParam_gen.passive1[0][0],
    max_anemo_dmg_: skillParam_gen.passive1[1][0],
    twoAnemoOrTwoPhec_mult_: skillParam_gen.passive1[2][0],
    twoAnemoAndTwoPhec_mult_: skillParam_gen.passive1[3][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    dmg_: skillParam_gen.passive2[1][0],
    maxStacks: skillParam_gen.passive2[2][0],
    stackGainPerChar: skillParam_gen.passive2[3][0],
  },
  lockedPassive: {
    cdReduce: skillParam_gen.lockedPassive![0][0],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    anemo_phec_dmg_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    three: skillParam_gen.constellation6[0],
    crit_dmg_: skillParam_gen.constellation6[1],
  },
} as const

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

export const phecElement = threshold(
  tally.pyro,
  1,
  constant('pyro'),
  threshold(
    tally.hydro,
    1,
    constant('hydro'),
    threshold(
      tally.electro,
      1,
      constant('electro'),
      threshold(tally.cryo, 1, constant('cryo'), constant('physical'))
    )
  )
)

const a1Phec_dmg_ = min(
  prod(
    input.premod.atk,
    1 / dm.passive1.atkFactor,
    percent(dm.passive1.anemo_dmg_)
  ),
  percent(dm.passive1.max_anemo_dmg_)
)
export const a1Phec_anemo_dmg_ = greaterEq(
  input.asc,
  1,
  unequal(phecElement, 'physical', a1Phec_dmg_)
)
export const a1Phec_pyro_dmg_ = greaterEq(
  input.asc,
  1,
  equal(phecElement, 'pyro', a1Phec_dmg_)
)
export const a1Phec_hydro_dmg_ = greaterEq(
  input.asc,
  1,
  equal(phecElement, 'hydro', a1Phec_dmg_)
)
export const a1Phec_electro_dmg_ = greaterEq(
  input.asc,
  1,
  equal(phecElement, 'electro', a1Phec_dmg_)
)
export const a1Phec_cryo_dmg_ = greaterEq(
  input.asc,
  1,
  equal(phecElement, 'cryo', a1Phec_dmg_)
)

export const a1Phec_sturm_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.asc,
      1,
      subscript(
        sum(
          greaterEq(
            sum(
              greaterEq(tally.pyro, 2, 1),
              greaterEq(tally.hydro, 2, 1),
              greaterEq(tally.electro, 2, 1),
              greaterEq(tally.cryo, 2, 1)
            ),
            1,
            1
          ),
          greaterEq(tally.anemo, 2, 1)
        ),
        [
          0,
          dm.passive1.twoAnemoOrTwoPhec_mult_ - 1,
          dm.passive1.twoAnemoAndTwoPhec_mult_ - 1,
        ],
        { unit: '%' }
      )
    )
  ),
  { pivot: true }
)

export const a4StacksArr = range(1, dm.passive2.maxStacks)
export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
const a4Stacks = lookup(
  condA4Stacks,
  objKeyMap(a4StacksArr, (k) => constant(k)),
  naught
)
export const a4Stacks_sturm_dmg_ = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.dmg_), a4Stacks)
)

const c1Phec_sturm_mult_ = prod(
  percent(dm.constellation1.dmg),
  a1Phec_sturm_mult_
)

export const condC4SwirlPaths = Object.fromEntries(
  absorbableEle.map((e) => [e, [key, `c4Swirl${e}`]])
)
export const condC4Swirls = Object.fromEntries(
  absorbableEle.map((e) => [e, condReadNode(condC4SwirlPaths[e])])
)
export const c4Swirls_anemo_dmg_ = greaterEq(
  input.constellation,
  4,
  greaterEq(
    sum(...absorbableEle.map((ele) => equal(ele, condC4Swirls[ele], 1))),
    1,
    dm.constellation4.anemo_phec_dmg_
  )
)
export const c4Swirls_ele_dmg_ = objKeyValMap(absorbableEle, (ele) => [
  `${ele}_dmg_`,
  greaterEq(
    input.constellation,
    4,
    equal(ele, condC4Swirls[ele], dm.constellation4.anemo_phec_dmg_)
  ),
])

export const c6Stacks_critDMG_ = greaterEq(
  input.constellation,
  6,
  greaterEq(input.asc, 4, prod(percent(dm.constellation6.crit_dmg_), a4Stacks))
)

const phecSturmData: Data = {
  premod: {
    all_dmg_: a4Stacks_sturm_dmg_,
  },
  hit: {
    ele: phecElement,
  },
}
const anemoSturmData: Data = {
  premod: {
    all_dmg_: a4Stacks_sturm_dmg_,
  },
  ...hitEle.anemo,
}

export const dmgFormulas = {
  normal: {
    na1: dmgNode('atk', dm.normal.hitArr[0], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na21: dmgNode('atk', dm.normal.hitArr[2], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na22: dmgNode('atk', dm.normal.hitArr[1], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na31: dmgNode('atk', dm.normal.hitArr[4], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na32: dmgNode('atk', dm.normal.hitArr[3], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na41: dmgNode('atk', dm.normal.hitArr[5], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na42: dmgNode('atk', dm.normal.hitArr[6], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na51: dmgNode('atk', dm.normal.hitArr[7], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    na52: dmgNode('atk', dm.normal.hitArr[8], 'normal', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
  },
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged', {
      premod: { all_dmg_: a4Stacks_sturm_dmg_ },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    na1: dmgNode(
      'atk',
      dm.skill.hitArr[0],
      'normal',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na21: dmgNode(
      'atk',
      dm.skill.hitArr[2],
      'normal',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na22: dmgNode(
      'atk',
      dm.skill.hitArr[1],
      'normal',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na31: dmgNode(
      'atk',
      dm.skill.hitArr[4],
      'normal',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na32: dmgNode(
      'atk',
      dm.skill.hitArr[3],
      'normal',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na41: dmgNode(
      'atk',
      dm.skill.hitArr[5],
      'normal',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na42: dmgNode(
      'atk',
      dm.skill.hitArr[6],
      'normal',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na51: dmgNode(
      'atk',
      dm.skill.hitArr[7],
      'normal',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    na52: dmgNode(
      'atk',
      dm.skill.hitArr[8],
      'normal',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    ca1: dmgNode(
      'atk',
      dm.skill.cDmg1,
      'charged',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    ca2: dmgNode(
      'atk',
      dm.skill.cDmg2,
      'charged',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    fourWind1: dmgNode(
      'atk',
      dm.skill.fourWindDmg1,
      'skill',
      phecSturmData,
      a1Phec_sturm_mult_
    ),
    fourWind2: dmgNode(
      'atk',
      dm.skill.fourWindDmg2,
      'skill',
      anemoSturmData,
      a1Phec_sturm_mult_
    ),
    azure1: dmgNode(
      'atk',
      dm.skill.azureDmg1,
      'charged',
      phecSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
    azure2: dmgNode(
      'atk',
      dm.skill.azureDmg2,
      'charged',
      anemoSturmData,
      a1Phec_sturm_mult_,
      'skill'
    ),
  },
  burst: {
    dmg1: dmgNode('atk', dm.burst.dmg1, 'burst', {
      hit: {
        ele: compareEq(phecElement, 'physical', constant('anemo'), phecElement),
      },
    }),
    dmg2: dmgNode('atk', dm.burst.dmg2, 'burst'),
  },
  passive1: {
    a1Phec_anemo_dmg_,
    a1Phec_pyro_dmg_,
    a1Phec_hydro_dmg_,
    a1Phec_electro_dmg_,
    a1Phec_cryo_dmg_,
  },
  constellation1: {
    fourWind1: greaterEq(
      input.constellation,
      1,
      dmgNode(
        'atk',
        dm.skill.fourWindDmg1,
        'skill',
        phecSturmData,
        c1Phec_sturm_mult_
      )
    ),
    fourWind2: greaterEq(
      input.constellation,
      1,
      dmgNode(
        'atk',
        dm.skill.fourWindDmg2,
        'skill',
        anemoSturmData,
        c1Phec_sturm_mult_
      )
    ),
    azure1: greaterEq(
      input.constellation,
      1,
      dmgNode(
        'atk',
        dm.skill.azureDmg1,
        'charged',
        phecSturmData,
        c1Phec_sturm_mult_,
        'skill'
      )
    ),
    azure2: greaterEq(
      input.constellation,
      1,
      dmgNode(
        'atk',
        dm.skill.azureDmg2,
        'charged',
        anemoSturmData,
        c1Phec_sturm_mult_,
        'skill'
      )
    ),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.dmg), input.total.atk),
        'elemental',
        hitEle.anemo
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
    anemo_dmg_: a1Phec_anemo_dmg_,
    pyro_dmg_: a1Phec_pyro_dmg_,
    hydro_dmg_: a1Phec_hydro_dmg_,
    electro_dmg_: a1Phec_electro_dmg_,
    cryo_dmg_: a1Phec_cryo_dmg_,
    critDMG_: c6Stacks_critDMG_,
  },
  teamBuff: {
    premod: {
      anemo_dmg_: c4Swirls_anemo_dmg_,
      ...c4Swirls_ele_dmg_,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
infoMut(dmgFormulas.skill.azure1, { multi: 2 })
infoMut(dmgFormulas.skill.azure2, { multi: 2 })
infoMut(dmgFormulas.constellation1.azure1, { multi: 2 })
infoMut(dmgFormulas.constellation1.azure2, { multi: 2 })
