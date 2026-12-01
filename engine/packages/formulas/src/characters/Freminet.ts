import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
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
  naught,
  one,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Freminet' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
    ],
  },
  charged: {
    spin_dmg: skillParam_gen.auto[a++],
    final_dmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    thrustDmg: skillParam_gen.skill[s++],
    thornDmg: skillParam_gen.skill[s++],
    frostDmg: skillParam_gen.skill[s++],
    level0Dmg: skillParam_gen.skill[s++],
    level1CryoDmg: skillParam_gen.skill[s++],
    level1PhysDmg: skillParam_gen.skill[s++],
    level2CryoDmg: skillParam_gen.skill[s++],
    level2PhysDmg: skillParam_gen.skill[s++],
    level3CryoDmg: skillParam_gen.skill[s++],
    level3PhysDmg: skillParam_gen.skill[s++],
    level4Dmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    thornInterval: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cdDecrease: skillParam_gen.passive1[0][0],
  },
  passive2: {
    pressure_dmg_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    pressure_critRate_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    energyGen: skillParam_gen.constellation2[0],
    level4EnergyGen: skillParam_gen.constellation2[1],
  },
  constellation4: {
    atk_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    maxStacks: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[3],
  },
  constellation6: {
    critDMG_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    maxStacks: skillParam_gen.constellation6[2],
    cd: skillParam_gen.constellation6[3],
  },
} as const

export const [condStalkPath, condStalk] = cond(key, 'stalk')
export const stalkFrost_dmg_ = compareEq(
  condStalk,
  'on',
  infoMut(percent(2), { name: ct.ch('frost_dmgMult_') }),
  one
)

export const [condA4AfterShatterPath, condA4AfterShatter] = cond(
  key,
  'a4AfterShatter'
)
export const a4AfterShatter_pressure_dmg_ = infoMut(
  greaterEq(
    input.asc,
    4,
    equal(condA4AfterShatter, 'on', dm.passive2.pressure_dmg_)
  ),
  { unit: '%' }
)

export const c1Pressure_critRate_ = infoMut(
  greaterEq(input.constellation, 1, dm.constellation1.pressure_critRate_),
  { unit: '%' }
)

export const [condC4C6StacksPath, condC4C6Stacks] = cond(key, 'c4C6Stacks')
export const c4C6StacksArr = range(1, dm.constellation6.maxStacks)
export const c4Stacks_atk_ = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4C6Stacks,
    objKeyMap(c4C6StacksArr, (stack) =>
      prod(dm.constellation4.atk_, Math.min(dm.constellation4.maxStacks, stack))
    ),
    naught
  )
)
export const c6Stacks_critDMG_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC4C6Stacks,
    objKeyMap(c4C6StacksArr, (stack) =>
      prod(dm.constellation6.critDMG_, stack)
    ),
    naught
  )
)

const pressureAddl: Data = {
  premod: {
    skill_dmg_: a4AfterShatter_pressure_dmg_,
    skill_critRate_: c1Pressure_critRate_,
  },
}
const physPressureAddl: Data = {
  ...pressureAddl,
  hit: { ele: constant('physical') },
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spinningDmg: dmgNode('atk', dm.charged.spin_dmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.final_dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    thrustDmg: dmgNode('atk', dm.skill.thrustDmg, 'skill'),
    frostDmg: dmgNode(
      'atk',
      dm.skill.frostDmg,
      'skill',
      undefined,
      stalkFrost_dmg_
    ),
    level0Dmg: dmgNode('atk', dm.skill.level0Dmg, 'skill', pressureAddl),
    level1CryoDmg: dmgNode(
      'atk',
      dm.skill.level1CryoDmg,
      'skill',
      pressureAddl
    ),
    level1PhysDmg: dmgNode(
      'atk',
      dm.skill.level1PhysDmg,
      'skill',
      physPressureAddl
    ),
    level2CryoDmg: dmgNode(
      'atk',
      dm.skill.level2CryoDmg,
      'skill',
      pressureAddl
    ),
    level2PhysDmg: dmgNode(
      'atk',
      dm.skill.level2PhysDmg,
      'skill',
      physPressureAddl
    ),
    level3CryoDmg: dmgNode(
      'atk',
      dm.skill.level3CryoDmg,
      'skill',
      pressureAddl
    ),
    level3PhysDmg: dmgNode(
      'atk',
      dm.skill.level3PhysDmg,
      'skill',
      physPressureAddl
    ),
    level4Dmg: dmgNode('atk', dm.skill.level4Dmg, 'skill', physPressureAddl),
    thornDmg: dmgNode('atk', dm.skill.thornDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
  },
}
export const normalC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    autoBoost: normalC3,
    atk_: c4Stacks_atk_,
    critDMG_: c6Stacks_critDMG_,
  },
})
