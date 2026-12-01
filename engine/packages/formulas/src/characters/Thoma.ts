import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Thoma' satisfies CharacterKey
export const elementKey = 'pyro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    hpShield_: skillParam_gen.skill[s++],
    baseShield: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    maxHpShield_: skillParam_gen.skill[s++],
    maxBaseShield: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressDmg: skillParam_gen.burst[b++],
    collapseDmg: skillParam_gen.burst[b++],
    hpShield_: skillParam_gen.burst[b++],
    baseShield: skillParam_gen.burst[b++],
    shieldDuration: skillParam_gen.burst[b++][0],
    unknown: skillParam_gen.burst[b++][0],
    scorchingDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    shield_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
    maxStacks: skillParam_gen.passive1[2][0],
    cd: skillParam_gen.passive1[3][0],
  },
  passive2: {
    collapse_dmgInc: skillParam_gen.passive2[0][0],
  },
  c2: {
    burstDuration: skillParam_gen.constellation2[0],
  },
  c4: {
    energyRestore: skillParam_gen.constellation4[0],
  },
  c6: {
    auto_dmg: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
  },
} as const

export const [condP1BarrierStacksPath, condP1BarrierStacks] = cond(
  key,
  'p1BarrierStacks'
)
// This should technically only apply to the active character, but I am trying
// to minimize the amount of jank active character fixes.
export const p1_shield_ = greaterEq(
  input.asc,
  1,
  lookup(
    condP1BarrierStacks,
    Object.fromEntries(
      range(1, dm.passive1.maxStacks).map((stacks) => [
        stacks,
        constant(stacks * dm.passive1.shield_),
      ])
    ),
    naught
  )
)

export const p2Collapse_dmgInc = infoMut(
  greaterEq(input.asc, 4, prod(input.total.hp, dm.passive2.collapse_dmgInc)),
  { variant: elementKey }
)

export const [condC6AfterBarrierPath, condC6AfterBarrier] = cond(
  key,
  'c6AfterBarrier'
)
export const c6_normal_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(condC6AfterBarrier, 'on', dm.c6.auto_dmg)
)
export const c6_charged_dmg_ = { ...c6_normal_dmg_ }
export const c6_plunging_dmg_ = { ...c6_normal_dmg_ }

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    minShield: shieldNodeTalent(
      'hp',
      dm.skill.hpShield_,
      dm.skill.baseShield,
      'skill'
    ),
    minPyroShield: shieldElement(
      'pyro',
      shieldNodeTalent('hp', dm.skill.hpShield_, dm.skill.baseShield, 'skill')
    ),
    maxShield: shieldNodeTalent(
      'hp',
      dm.skill.maxHpShield_,
      dm.skill.maxBaseShield,
      'skill'
    ),
    maxPyroShield: shieldElement(
      'pyro',
      shieldNodeTalent(
        'hp',
        dm.skill.maxHpShield_,
        dm.skill.maxBaseShield,
        'skill'
      )
    ),
  },
  burst: {
    pressDmg: dmgNode('atk', dm.burst.pressDmg, 'burst'),
    collapseDmg: dmgNode('atk', dm.burst.collapseDmg, 'burst', {
      premod: { burst_dmgInc: p2Collapse_dmgInc },
    }),
    shield: shieldNodeTalent(
      'hp',
      dm.burst.hpShield_,
      dm.burst.baseShield,
      'burst'
    ),
    pyroShield: shieldElement(
      'pyro',
      shieldNodeTalent('hp', dm.burst.hpShield_, dm.burst.baseShield, 'burst')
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
      shield_: p1_shield_,
      normal_dmg_: c6_normal_dmg_,
      charged_dmg_: c6_charged_dmg_,
      plunging_dmg_: c6_plunging_dmg_,
    },
  },
})
infoMut(dmgFormulas.skill.minPyroShield, { variant: elementKey })
infoMut(dmgFormulas.skill.maxPyroShield, { variant: elementKey })
infoMut(dmgFormulas.burst.pyroShield, { variant: elementKey })
