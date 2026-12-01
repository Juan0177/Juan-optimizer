import { range } from '@genshin-optimizer/common/util'
import {
  allElementWithPhyKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'AratakiItto' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0],
      skillParam_gen.auto[1],
      skillParam_gen.auto[2],
      skillParam_gen.auto[3],
    ],
  },
  charged: {
    sSlash: skillParam_gen.auto[4],
    akSlash: skillParam_gen.auto[5],
    akFinal: skillParam_gen.auto[6],
    stam: skillParam_gen.auto[7][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[8],
    low: skillParam_gen.auto[9],
    high: skillParam_gen.auto[10],
  },
  ss: {
    //Superlative Superstrength
    duration: skillParam_gen.auto[11][0],
  },
  skill: {
    dmg: skillParam_gen.skill[0],
    hp: skillParam_gen.skill[1],
    duration: skillParam_gen.skill[2][0],
    ss_cd: skillParam_gen.skill[3][0],
    cd: skillParam_gen.skill[4][0],
  },
  burst: {
    atkSpd: skillParam_gen.burst[0][0],
    defConv: skillParam_gen.burst[1],
    resDec: skillParam_gen.burst[2][0],
    duration: skillParam_gen.burst[3][0],
    cd: skillParam_gen.burst[4][0],
    cost: skillParam_gen.burst[5][0],
  },
  passive1: {
    maxStacks: 3,
    atkSPD_: 0.1,
  },
  passive2: {
    def_: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    initialStacks: skillParam_gen.constellation1[0],
    timedStacks: skillParam_gen.constellation1[1],
  },
  constellation2: {
    burstCdRed: skillParam_gen.constellation2[0],
    energyRegen: skillParam_gen.constellation2[1],
  },
  constellation4: {
    def_: skillParam_gen.constellation4[0],
    atk_: skillParam_gen.constellation4[1],
    duration: skillParam_gen.constellation4[2],
  },
  constellation6: {
    charged_critDMG_: skillParam_gen.constellation6[0],
  },
}

export const [condBurstPath, condBurst] = cond(key, 'burst')
export const [condP1Path, condP1] = cond(key, 'passive1')
export const [condC4Path, condC4] = cond(key, 'constellation4')

const nodeSkillHP = prod(
  subscript(input.total.skillIndex, dm.skill.hp, { path: 'hp_' }),
  input.total.hp
)
export const nodeBurstAtk = equal(
  condBurst,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.defConv, { path: 'def_' }),
    input.total.def
  )
)
export const nodeBurstAtkSpd = equal(condBurst, 'on', dm.burst.atkSpd, {
  path: 'atkSPD_',
})
export const allNodeBurstRes = Object.fromEntries(
  allElementWithPhyKeys.map((ele) => [
    `${ele}_res_`,
    equal(condBurst, 'on', -dm.burst.resDec),
  ])
)
const nodeBurstInfusion = equalStr(condBurst, 'on', 'geo')
export const nodeA4Bonus = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.def_), input.premod.def)
)
export const nodeP1AtkSpd = greaterEq(
  input.asc,
  4,
  lookup(
    condP1,
    Object.fromEntries(
      range(1, dm.passive1.maxStacks).map((i) => [
        i,
        constant(dm.passive1.atkSPD_ * i),
      ])
    ),
    0,
    { path: 'atkSPD_' }
  )
)
export const nodeC4Atk = equal(
  condC4,
  'on',
  greaterEq(input.constellation, 4, dm.constellation4.atk_)
)
export const nodeC4Def = equal(
  condC4,
  'on',
  greaterEq(input.constellation, 4, dm.constellation4.def_)
)
export const nodeC6CritDMG = greaterEq(
  input.constellation,
  6,
  dm.constellation6.charged_critDMG_
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    sSlash: dmgNode('atk', dm.charged.sSlash, 'charged'),
    akSlash: dmgNode('atk', dm.charged.akSlash, 'charged', {
      premod: { charged_dmgInc: nodeA4Bonus },
    }),
    akFinal: dmgNode('atk', dm.charged.akFinal, 'charged', {
      premod: { charged_dmgInc: nodeA4Bonus },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    hp: nodeSkillHP,
  },
  burst: {
    defConv: nodeBurstAtk,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      atk_: nodeC4Atk,
      def_: nodeC4Def,
    },
  },
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    charged_critDMG_: nodeC6CritDMG,
    atk: nodeBurstAtk,
    atkSPD_: sum(nodeBurstAtkSpd, nodeP1AtkSpd),
    ...allNodeBurstRes,
  },
  infusion: {
    nonOverridableSelf: nodeBurstInfusion,
  },
})
infoMut(dmgFormulas.skill.hp, { variant: 'heal' })
