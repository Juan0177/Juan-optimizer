import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  one,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customShieldNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
} from './dataUtil'

export const key = 'Yanfei' satisfies CharacterKey
export const elementKey = 'pyro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    dmgArr: [
      skillParam_gen.auto[a++], // 0 seals
      skillParam_gen.auto[a++], // 1 seal
      skillParam_gen.auto[a++], // 2 seals
      skillParam_gen.auto[a++], // 3 seals
      skillParam_gen.auto[a++], // 4 seals
    ],
    unknown: {
      arr: [
        skillParam_gen.auto[a++][0],
        skillParam_gen.auto[a++][0],
        skillParam_gen.auto[a++][0],
        skillParam_gen.auto[a++][0],
        skillParam_gen.auto[a++][0],
      ],
    },
    stamina: skillParam_gen.auto[a++][0],
    sealStaminaRed_: skillParam_gen.auto[a++][0],
    maxSeals: 3,
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  sealDuration: skillParam_gen.auto[a++][0],
  // There is another unknown here for auto
  skill: {
    dmg: skillParam_gen.skill[0],
    cd: skillParam_gen.skill[1][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    charged_dmg_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    sealInterval: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    seal_pyro_dmg_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    dmg: percent(skillParam_gen.passive2[0][0]),
  },
  c1: {
    sealStaminaRed_: skillParam_gen.constellation1[0],
  },
  c2: {
    hpThresh: skillParam_gen.constellation2[0],
    charged_critRate_: skillParam_gen.constellation2[1],
  },
  c4: {
    hpShield_: skillParam_gen.constellation4[0],
    duration: 15,
  },
  c6: {
    extraSeals: skillParam_gen.constellation6[0],
  },
} as const

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurst_charged_dmg_ = equal(
  condAfterBurst,
  'on',
  subscript(input.total.burstIndex, dm.burst.charged_dmg_)
)

export const [condP1SealsPath, condP1Seals] = cond(key, 'p1Seals')
const sealsArr = range(1, 4)
export const p1_pyro_dmg_ = greaterEq(
  input.asc,
  1,
  prod(
    lookup(
      condP1Seals,
      objKeyMap(sealsArr, (seal) =>
        // Only allow 4th seal for c6.
        seal === 4 ? greaterEq(input.constellation, 6, seal) : constant(seal)
      ),
      naught
    ),
    dm.passive1.seal_pyro_dmg_
  )
)

const a4_dmg = greaterEq(
  input.asc,
  4,
  customDmgNode(prod(input.total.atk, dm.passive2.dmg), 'charged')
)

export const [condC2EnemyHpPath, condC2EnemyHp] = cond(key, 'c2EnemyHp')
export const c2EnemyHp_critRate_ = greaterEq(
  input.constellation,
  2,
  enemyHpUptime(condC2EnemyHp, 'on', dm.c2.charged_critRate_)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: Object.fromEntries(
    dm.charged.dmgArr.map((arr, i) => [
      i,
      i < 4
        ? dmgNode('atk', arr, 'charged')
        : greaterEq(input.constellation, 6, dmgNode('atk', arr, 'charged')),
    ])
  ),
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive2: {
    dmg: a4_dmg,
    probabilistic_dmg: prod(
      lookup(
        input.hit.hitMode,
        {
          hit: naught,
          critHit: one,
          avgHit: input.total.cappedCritRate,
        },
        naught
      ),
      a4_dmg
    ),
  },
  constellation4: {
    pyro_shield: greaterEq(
      input.constellation,
      4,
      shieldElement(
        elementKey,
        customShieldNode(prod(input.total.hp, dm.c4.hpShield_))
      )
    ),
    norm_shield: greaterEq(
      input.constellation,
      4,
      customShieldNode(prod(input.total.hp, dm.c4.hpShield_))
    ),
  },
} as const

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    charged_dmg_: afterBurst_charged_dmg_,
    charged_critRate_: c2EnemyHp_critRate_,
    pyro_dmg_: p1_pyro_dmg_,
  },
})
