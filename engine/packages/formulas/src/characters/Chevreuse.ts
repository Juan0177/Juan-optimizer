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
  percent,
  prod,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Chevreuse' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    pressDmg: skillParam_gen.skill[s++],
    holdDmg: skillParam_gen.skill[s++],
    ballDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    healBase: skillParam_gen.skill[s++],
    healFlat: skillParam_gen.skill[s++],
    bladeDmg: skillParam_gen.skill[s++],
    bladeInterval: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    grenadeDmg: skillParam_gen.burst[b++],
    shellDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    pyroElectro_enemyRes_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    atk_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
    max_atk_: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
    cd: skillParam_gen.constellation2[1],
  },
  constellation6: {
    triggerLength: skillParam_gen.constellation6[0],
    heal: skillParam_gen.constellation6[1],
    pyroElectro_dmg_: skillParam_gen.constellation6[2],
    duration: skillParam_gen.constellation6[3],
    maxStacks: skillParam_gen.constellation6[4],
  },
} as const

export const onlyPyroElectroTeam = greaterEq(
  tally.electro,
  1,
  equal(tally.ele, 2, 1)
)
export const [condA1AfterOverloadPath, condA1AfterOverload] = cond(
  key,
  'a1AfterOverload'
)
export const a1AfterOverload_pyro_enemyRes_ = greaterEq(
  input.asc,
  1,
  equal(
    onlyPyroElectroTeam,
    1,
    equal(condA1AfterOverload, 'on', -dm.passive1.pyroElectro_enemyRes_)
  )
)
export const a1AfterOverload_electro_enemyRes_ = {
  ...a1AfterOverload_pyro_enemyRes_,
}

export const [condA4AfterBallPath, condA4AfterBall] = cond(key, 'a4AfterBall')
const a4AfterBall_atk_opt = greaterEq(
  input.asc,
  4,
  equal(
    condA4AfterBall,
    'on',
    min(
      prod(
        percent(dm.passive2.atk_),
        infoMut({ ...input.total.hp }, { pivot: true }),
        1 / 1000
      ),
      percent(dm.passive2.max_atk_)
    )
  ),
  {
    path: 'atk_',
    isTeamBuff: true,
  }
)
export const a4AfterBall_atk_ = equal(
  sum(equal(target.charEle, 'pyro', 1), equal(target.charEle, 'electro', 1)),
  1,
  a4AfterBall_atk_opt
)

export const c6AfterHealStacksArr = range(1, dm.constellation6.maxStacks)
export const [condC6AfterHealStacksPath, condC6AfterHealStacks] = cond(
  key,
  'c6AfterHealStacks'
)
export const c6AfterHeal_pyro_dmg_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6AfterHealStacks,
    objKeyMap(c6AfterHealStacksArr, (stack) =>
      percent(stack * dm.constellation6.pyroElectro_dmg_)
    ),
    naught
  )
)
export const c6AfterHeal_electro_dmg_ = { ...c6AfterHeal_pyro_dmg_ }

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pressDmg: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    holdDmg: dmgNode('atk', dm.skill.holdDmg, 'skill'),
    ballDmg: dmgNode('atk', dm.skill.ballDmg, 'skill'),
    heal: healNodeTalent('hp', dm.skill.healBase, dm.skill.healFlat, 'skill'),
    bladeDmg: dmgNode('atk', dm.skill.bladeDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    grenadeDmg: dmgNode('atk', dm.burst.grenadeDmg, 'burst'),
    shellDmg: dmgNode('atk', dm.burst.shellDmg, 'burst'),
  },
  passive2: {
    a4AfterBall_atk_: a4AfterBall_atk_opt,
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.dmg), input.total.atk),
        'skill',
        { hit: { ele: constant('pyro') } }
      )
    ),
  },
  constellation6: {
    heal: greaterEq(
      input.constellation,
      6,
      healNode('hp', dm.constellation6.heal, 0)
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
      pyro_enemyRes_: a1AfterOverload_pyro_enemyRes_,
      electro_enemyRes_: a1AfterOverload_electro_enemyRes_,
      pyro_dmg_: c6AfterHeal_pyro_dmg_,
      electro_dmg_: c6AfterHeal_electro_dmg_,
      atk_: a4AfterBall_atk_,
    },
  },
})
