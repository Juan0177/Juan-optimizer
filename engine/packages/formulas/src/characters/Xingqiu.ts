import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  one,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { st } from '../names'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Xingqiu' satisfies CharacterKey
const elementKey = 'hydro' satisfies ElementKey

const skillParam_gen = allStats.char.skillParam[key]

let s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], //1
      skillParam_gen.auto[1], //2
      skillParam_gen.auto[2], //3
      // (skillParam_gen.auto[3]),
      skillParam_gen.auto[4], //4
      skillParam_gen.auto[5], //5
      // (skillParam_gen.auto[6]),
    ],
  },
  charged: {
    hit1: skillParam_gen.auto[7],
    hit2: skillParam_gen.auto[8],
    stamina: skillParam_gen.auto[9][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[10],
    low: skillParam_gen.auto[11],
    high: skillParam_gen.auto[12],
  },
  skill: {
    hit1: skillParam_gen.skill[s++],
    hit2: skillParam_gen.skill[s++],
    dmgRed_: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    hydro_dmg_: 0.2,
  },
  constellation2: {
    hydro_enemyRes_: -0.15,
    burst_duration: 3,
  },
  constellation4: {
    dmg_: 1.5,
  },
} as const

export const nodeA4 = greaterEq(input.asc, 4, dm.passive2.hydro_dmg_)

export const [condC2Path, condC2] = cond(key, 'c2')
export const nodeC2 = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', dm.constellation2.hydro_enemyRes_)
)

export const [condSkillPath, condSkill] = cond(key, 'skill')

export const [condBurstPath, condBurst] = cond(key, 'burst')
export const nodeC4 = infoMut(
  compareEq(
    greaterEq(input.constellation, 4, equal(condBurst, 'on', 1)),
    1,
    dm.constellation4.dmg_,
    one
  ),
  { name: st('dmgMult.skill'), unit: '%' }
)

const nodeSkillDmgRed_ = equal(
  condSkill,
  'on',
  sum(
    subscript(input.total.skillIndex, dm.skill.dmgRed_, { unit: '%' }),
    min(percent(0.24), prod(percent(0.2), input.premod.hydro_dmg_))
  )
)

const nodeA1Heal = greaterEq(
  input.asc,
  1,
  customHealNode(prod(input.total.hp, percent(0.06)))
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.hit1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.hit2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press1: dmgNode('atk', dm.skill.hit1, 'skill', undefined, nodeC4),
    press2: dmgNode('atk', dm.skill.hit2, 'skill', undefined, nodeC4),
    dmgRed_: nodeSkillDmgRed_,
  },
  passive1: {
    healing: nodeA1Heal,
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst', {
      hit: { ele: constant(elementKey) },
    }),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    hydro_dmg_: nodeA4,
  },
  teamBuff: {
    premod: {
      hydro_enemyRes_: nodeC2,
      dmgRed_: infoMut(nodeSkillDmgRed_, { path: 'dmgRed_' }),
    },
  },
})
