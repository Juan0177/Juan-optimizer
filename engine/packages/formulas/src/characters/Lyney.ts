import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats, getCharEle } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  equal,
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
  tally,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Lyney' satisfies CharacterKey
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
      skillParam_gen.auto[++a], // 3x2, skip one entry
      skillParam_gen.auto[++a],
    ],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  charged: {
    aimed: skillParam_gen.auto[++a],
    fullyAimed: skillParam_gen.auto[++a],
    propDmg: skillParam_gen.auto[++a],
    hpCost: skillParam_gen.auto[++a],
    hatHp: skillParam_gen.auto[++a],
    hatDuration: skillParam_gen.auto[++a][0],
    pyrotechnicDmg: skillParam_gen.auto[++a],
    thornDmg: skillParam_gen.auto[++a],
    thornInterval: skillParam_gen.auto[++a][0],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    dmgInc: skillParam_gen.skill[s++],
    hpRegen: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    fireworkDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    energy: skillParam_gen.passive1[0][0],
    propAddlDmg: skillParam_gen.passive1[1][0],
  },
  passive2: {
    dmg_: skillParam_gen.passive2[0][0],
    extraDmg_: skillParam_gen.passive2[1][0],
  },
  constellation2: {
    critDmg_: skillParam_gen.constellation2[0],
    stackCd: skillParam_gen.constellation2[1],
    maxStacks: skillParam_gen.constellation2[2],
  },
  constellation4: {
    enemy_pyro_res_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
  },
} as const

export const [condPropStacksPath, condPropStacks] = cond(key, 'propStacks')
export const propStacksArr = range(1, 5)
const propStacks = infoMut(
  lookup(
    condPropStacks,
    objKeyMap(propStacksArr, (stacks) => constant(stacks)),
    constant(0)
  ),
  { name: ct.ch('propStacks') }
)

const skillDmgInc = prod(
  propStacks,
  subscript(input.total.skillIndex, dm.skill.dmgInc, { unit: '%' }),
  input.total.atk
)

export const [condA1DrainHpPath, condA1DrainHp] = cond(key, 'a1DrainHp')
export const a1_hatDmgInc = greaterEq(
  input.asc,
  1,
  equal(
    condA1DrainHp,
    'on',
    prod(percent(dm.passive1.propAddlDmg), input.total.atk)
  )
)

export const [condA4AffectedByPyroPath, condA4AffectedByPyro] = cond(
  key,
  'a4AffectedByPyro'
)
const numPyroOther = infoMut(min(2, sum(tally.pyro, -1)), { asConst: true })
export const a4AffectedByPyro_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4AffectedByPyro,
    'on',
    sum(
      percent(dm.passive2.dmg_),
      prod(percent(dm.passive2.extraDmg_), numPyroOther)
    )
  )
)

export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
export const c2StacksArr = range(1, dm.constellation2.maxStacks)
export const c2_critDMG_ = greaterEq(
  input.constellation,
  2,
  prod(
    percent(dm.constellation2.critDmg_),
    lookup(
      condC2Stacks,
      objKeyMap(c2StacksArr, (stacks) => constant(stacks)),
      naught
    )
  )
)

export const [condC4HitPath, condC4Hit] = cond(key, 'c4Hit')
export const c4_pyro_enemy_res_ = greaterEq(
  input.constellation,
  4,
  equal(condC4Hit, 'on', -dm.constellation4.enemy_pyro_res_)
)

const hit_ele_pyro = { hit: { ele: constant(getCharEle(key)) } }
const hat_addl: Data = {
  premod: { charged_dmgInc: a1_hatDmgInc },
  ...hit_ele_pyro,
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', hit_ele_pyro),
    prop: dmgNode('atk', dm.charged.propDmg, 'charged', hit_ele_pyro),
    hpCost: prod(
      subscript(input.total.autoIndex, dm.charged.hpCost, { unit: '%' }),
      input.total.hp
    ),
    hatHp: prod(
      subscript(input.total.autoIndex, dm.charged.hatHp, { unit: '%' }),
      input.total.hp
    ),
    pyrotechnic: dmgNode('atk', dm.charged.pyrotechnicDmg, 'charged', hat_addl),
    spiritbreath: dmgNode('atk', dm.charged.thornDmg, 'charged', {
      hit: { ele: constant('pyro'), reaction: constant('') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    skillDmgInc,
    hpRegen: healNodeTalent(
      'hp',
      dm.skill.hpRegen,
      new Array(15).fill(0),
      'skill',
      undefined,
      propStacks
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    fireworkDmg: dmgNode('atk', dm.burst.fireworkDmg, 'burst'),
  },
  passive1: {
    hatDmgInc: a1_hatDmgInc,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      dmgNode(
        'atk',
        dm.charged.pyrotechnicDmg,
        'charged',
        hit_ele_pyro,
        percent(dm.constellation6.dmg)
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC5,
    autoBoost: nodeC3,
    critDMG_: c2_critDMG_,
    all_dmg_: a4AffectedByPyro_dmg_,
    skill_dmgInc: skillDmgInc,
  },
  teamBuff: {
    premod: {
      pyro_enemyRes_: c4_pyro_enemy_res_,
    },
  },
})
