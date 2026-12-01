import { allElementKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  max,
  prod,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'YunJin' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3.1
      skillParam_gen.auto[a++], // 3.2
      skillParam_gen.auto[a++], // 4.1
      skillParam_gen.auto[a++], // 4.2
      skillParam_gen.auto[a++], // 5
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
    shield_: skillParam_gen.skill[s++],
    shield: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    dmg1: skillParam_gen.skill[s++],
    dmg2: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    dmgInc: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    triggerNum: skillParam_gen.burst[b++][0],
  },
  passive2: {
    dmgInc: skillParam_gen.passive2.map((a) => a[0]),
  },
  constellation2: {
    normalInc: skillParam_gen.constellation2[0],
  },
  constellation4: {
    def_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    atkSpd: skillParam_gen.constellation6[0],
  },
} as const

export const nodeA4 = infoMut(
  greaterEq(
    input.asc,
    4,
    subscript(
      sum(...allElementKeys.map((ele) => greaterEq(tally[ele], 1, 1))),
      [0, ...dm.passive2.dmgInc],
      { unit: '%' }
    )
  ),
  { unit: '%' }
)

export const [condBurstPath, condBurst] = cond(key, 'skill')
export const nodeSkill = equal(
  'on',
  condBurst,
  sum(
    prod(
      input.premod.def,
      sum(
        subscript(input.total.burstIndex, dm.burst.dmgInc, { unit: '%' }),
        nodeA4
      )
    )
  )
)

// C2 lasts 12 s after the burst, apart from the Formation's 30 hits: on with the Formation, or
// with its own condition (the rotation simulation sets it for the 12 s)
export const [condC2Path, condC2] = cond(key, 'c2')
export const nodeC2 = greaterEq(
  input.constellation,
  2,
  max(
    equal('on', condBurst, dm.constellation2.normalInc),
    equal('on', condC2, dm.constellation2.normalInc)
  )
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const nodeC4 = greaterEq(
  input.constellation,
  4,
  equal('on', condC4, dm.constellation4.def_)
)

export const nodeC6 = greaterEq(
  input.constellation,
  6,
  equal('on', condBurst, dm.constellation6.atkSpd)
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
    dmg: dmgNode('def', dm.skill.dmg, 'skill'),
    dmg1: dmgNode('def', dm.skill.dmg1, 'skill'),
    dmg2: dmgNode('def', dm.skill.dmg2, 'skill'),
    shield: shieldElement(
      'geo',
      shieldNodeTalent('hp', dm.skill.shield_, dm.skill.shield, 'skill')
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    dmgInc: nodeSkill,
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    def_: nodeC4,
  },
  teamBuff: {
    premod: {
      atkSPD_: nodeC6,
      normal_dmgInc: nodeSkill,
      normal_dmg_: nodeC2,
    },
  },
})
