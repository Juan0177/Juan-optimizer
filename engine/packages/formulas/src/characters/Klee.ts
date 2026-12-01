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
  naught,
  one,
  percent,
  prod,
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

export const key = 'Klee' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    jumptyDumptyDmg1: skillParam_gen.skill[s++],
    jumptyDumptyDmg2: skillParam_gen.skill[s++],
    jumptyDumptyDmg3: skillParam_gen.skill[s++],
    mineDmg: skillParam_gen.skill[s++],
    mineDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    unknown: skillParam_gen.burst[b++], // what is this??
    duration: skillParam_gen.burst[b++][0],
  },
  passive1: {
    charged_dmg_: 0.5,
  },
  lockedPassive: {
    duration: skillParam_gen.lockedPassive![0][0],
    mult: [
      skillParam_gen.lockedPassive![1][0],
      skillParam_gen.lockedPassive![2][0],
      skillParam_gen.lockedPassive![3][0],
    ],
    idk2: skillParam_gen.lockedPassive![4][0],
  },
  constellation1: {
    dmg_: 1.2,
    duration: skillParam_gen.constellation1[0],
    atk_: skillParam_gen.constellation1[1],
  },
  constellation2: {
    enemyDefRed_: 0.23,
  },
  constellation4: {
    dmg: 5.55,
    dmg_: skillParam_gen.constellation4[0],
  },
  constellation6: {
    team_pyro_dmg_: 0.1,
    self_pyro_dmg_: skillParam_gen.constellation6[0],
    chance1: skillParam_gen.constellation6[1],
    chance2: skillParam_gen.constellation6[2],
  },
} as const

export const boomCharged_dmg_ = greaterEq(
  input.asc,
  1,
  percent(dm.passive1.charged_dmg_)
)

export const [condC2Path, condC2] = cond(key, 'ExplosiveFrags')
export const enemyDefRed_ = greaterEq(
  input.constellation,
  2,
  equal('on', condC2, percent(dm.constellation2.enemyDefRed_))
)

export const [condC6Path, condC6] = cond(key, 'BlazingDelight')
export const team_pyro_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal('on', condC6, percent(dm.constellation6.team_pyro_dmg_))
  ),
  { path: 'pyro_dmg_', isTeamBuff: true }
)
const team_pyro_dmg_ = greaterEq(
  sum(
    equal(condLockHomework, 'on', unequal(target.charKey, key, 1)),
    unequal(condLockHomework, 'on', 1)
  ),
  1,
  team_pyro_dmg_disp
)

export const lockBadgeArr = range(1, dm.lockedPassive.mult.length)
export const [condLockBadgePath, condLockBadge] = cond(key, 'lockBadge')
export const lockBadge_mult_ = sum(
  one,
  equal(
    condLockHomework,
    'on',
    greaterEq(
      tally.hexerei,
      2,
      lookup(
        condLockBadge,
        objKeyMap(lockBadgeArr, (badge) =>
          percent(dm.lockedPassive.mult[badge - 1])
        ),
        naught
      )
    )
  )
)

export const [condLockC1Path, condLockC1] = cond(key, 'lockC1')
export const lockC1_atk_ = greaterEq(
  input.constellation,
  1,
  equal(condLockHomework, 'on', equal(condLockC1, 'on', dm.constellation1.atk_))
)

export const lockC4_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condLockHomework,
      'on',
      equal(input.activeCharKey, key, dm.constellation4.dmg_)
    )
  ),
  { path: 'all_dmg_' }
)

export const lockC6_pyro_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(
    condC6,
    'on',
    equal(condLockHomework, 'on', dm.constellation6.self_pyro_dmg_)
  )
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
    jumptyDumptyDmg: dmgNode('atk', dm.skill.jumptyDumptyDmg1, 'skill'),
    mineDmg: dmgNode('atk', dm.skill.mineDmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      dmgNode(
        'atk',
        dm.charged.dmg,
        'charged',
        {
          premod: {
            charged_dmg_: boomCharged_dmg_,
          },
        },
        lockBadge_mult_
      )
    ),
  },
  constellation1: {
    chainedReactionsDmg: greaterEq(
      input.constellation,
      1,
      dmgNode(
        'atk',
        dm.burst.dmg,
        'burst',
        undefined,
        percent(dm.constellation1.dmg_)
      )
    ),
  },
  constellation4: {
    sparklyExplosionDmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(percent(dm.constellation4.dmg), input.total.atk),
        'elemental',
        {
          hit: { ele: constant('pyro') },
          premod: {
            pyro_dmg_: lockC4_dmg_,
          },
        }
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    atk_: lockC1_atk_,
    pyro_dmg_: lockC6_pyro_dmg_,
  },
  teamBuff: {
    premod: {
      pyro_dmg_: team_pyro_dmg_,
      enemyDefRed_,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
