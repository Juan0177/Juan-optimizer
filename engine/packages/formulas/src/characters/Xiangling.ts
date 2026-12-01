import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  percent,
  prod,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { activeCharBuff, cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Xiangling' satisfies CharacterKey
const elementKey = 'pyro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4x4
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg1: skillParam_gen.burst[b++],
    dmg2: skillParam_gen.burst[b++],
    dmg3: skillParam_gen.burst[b++],
    dmgNado: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    atk_bonus: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    pyroRes: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    duration1: skillParam_gen.constellation2[0],
    duration2: skillParam_gen.constellation2[1],
    dmg: skillParam_gen.constellation2[2],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[0],
  },
  constellation6: {
    pyroDmg: skillParam_gen.constellation6[0],
  },
} as const

// A4
export const [condAfterChiliPath, condAfterChili] = cond(key, 'afterChili')
export const [afterChiliDisp, afterChili] = activeCharBuff(
  target.charKey,
  greaterEq(
    input.asc,
    4,
    equal('afterChili', condAfterChili, percent(dm.passive2.atk_bonus))
  ),
  { path: 'atk_' }
)

// C1
export const [condAfterGuobaHitPath, condAfterGuobaHit] = cond(
  key,
  'afterGuobaHit'
)
export const afterGuobaHit = greaterEq(
  input.constellation,
  1,
  equal('afterGuobaHit', condAfterGuobaHit, percent(-dm.constellation1.pyroRes))
)

// C6
export const [condDuringPyronadoPath, condDuringPyronado] = cond(
  key,
  'afterPyronado'
)
export const duringPyronado = greaterEq(
  input.constellation,
  6,
  equal(
    'duringPyronado',
    condDuringPyronado,
    percent(dm.constellation6.pyroDmg)
  )
)
// Pyronado snapshots before C6 starts: the sheet takes C6 back off its hits, unless the rotation
// simulator's timeline already snapshots them
const [, condTimeline] = cond(key, 'timeline')
const antiC6 = unequal(condTimeline, 'on', prod(duringPyronado, -1))

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press: dmgNode('atk', dm.skill.press, 'skill'),
  },
  burst: {
    dmg1: dmgNode('atk', dm.burst.dmg1, 'burst', {
      premod: { pyro_dmg_: antiC6 },
    }),
    dmg2: dmgNode('atk', dm.burst.dmg2, 'burst', {
      premod: { pyro_dmg_: antiC6 },
    }),
    dmg3: dmgNode('atk', dm.burst.dmg3, 'burst'),
    dmgNado: dmgNode('atk', dm.burst.dmgNado, 'burst', {
      premod: { pyro_dmg_: antiC6 },
    }),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation2.dmg)),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
  },
  teamBuff: {
    premod: {
      atk_: afterChili,
      pyro_dmg_: duringPyronado,
      pyro_enemyRes_: afterGuobaHit,
    },
  },
})
