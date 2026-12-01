import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  input,
  lessThan,
  lookup,
  naught,
  percent,
  prod,
  stellarDmgNode,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { any, cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'YaeMiko' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockRevelationPath, condLockRevelation] = cond(
  key,
  'lockRevelation'
)

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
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
    dmg1: skillParam_gen.skill[s++],
    dmg2: skillParam_gen.skill[s++],
    dmg3: skillParam_gen.skill[s++],
    dmg4: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    tenkoDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg: skillParam_gen.passive1[0][0],
    stellarDmg: skillParam_gen.passive1[1][0],
  },
  passive2: {
    eleMas_dmg_: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    dmgInc: skillParam_gen.lockedPassive![0][0],
    cd: skillParam_gen.lockedPassive![1][0],
    stellarDmg: skillParam_gen.lockedPassive![2][0],
    durationInc: skillParam_gen.lockedPassive![3][0],
  },
  constellation1: {
    enerRest: skillParam_gen.constellation1[0],
    electro_stellarconduct_dmg_: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation2: {
    unknown1: skillParam_gen.constellation2[0], //what is this?
    aoeInc: skillParam_gen.constellation2[1],
    unknown2: skillParam_gen.constellation2[2], //what is this?,
    eleMas: [
      skillParam_gen.constellation2[3],
      skillParam_gen.constellation2[4],
      skillParam_gen.constellation2[5],
      skillParam_gen.constellation2[6],
    ],
  },
  constellation4: {
    ele_dmg_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    energyRegen: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[3],
    burst_dmg_: skillParam_gen.constellation4[4],
  },
  constellation6: {
    defIgn_: skillParam_gen.constellation6[0],
    stellarconduct_critDMG_: skillParam_gen.constellation6[1],
  },
} as const

export const [condLockStellarRadianceScPath, condLockStellarRadianceSc] = cond(
  key,
  'lockStellarRadianceSc'
)

const nodeLk_dmgInc = prod(percent(dm.lockedPassive.dmgInc), input.total.atk)

export const [condC1Path, condC1] = cond(key, 'c1')
export const nodeC1_electro_dmg_ = greaterEq(
  input.constellation,
  1,
  equal(
    condLockRevelation,
    'on',
    equal(condC1, 'on', dm.constellation1.electro_stellarconduct_dmg_)
  )
)
export const nodeC1_stellarconduct_dmg_ = { ...nodeC1_electro_dmg_ }

export const condC2Arr = range(2, 4)
export const [condC2Path, condC2] = cond(key, 'c2')
export const nodeC2_eleMas = greaterEq(
  input.constellation,
  2,
  equal(
    condLockRevelation,
    'on',
    any(
      lookup(
        condC2,
        objKeyMap(condC2Arr, (stack) =>
          constant(dm.constellation2.eleMas[stack - 1])
        ),
        naught
      ),
      equal(target.charKey, key, 1),
      equal(input.activeCharKey, target.charKey, 1)
    )
  )
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const nodeC4 = greaterEq(
  input.constellation,
  4,
  equal('hit', condC4, dm.constellation4.ele_dmg_)
)
export const nodeC4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(condLockRevelation, 'on', dm.constellation4.burst_dmg_)
)

const nodeC6 = greaterEq(input.constellation, 6, dm.constellation6.defIgn_)
export const nodeC6_stellarconduct_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condLockRevelation, 'on', dm.constellation6.stellarconduct_critDMG_)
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
    dmg1: lessThan(
      input.constellation,
      2,
      dmgNode('atk', dm.skill.dmg1, 'skill')
    ),
    dmg2: dmgNode('atk', dm.skill.dmg2, 'skill', {
      premod: { enemyDefIgn_: nodeC6 },
    }),
    dmg3: dmgNode('atk', dm.skill.dmg3, 'skill', {
      premod: { enemyDefIgn_: nodeC6 },
    }),
    dmg4: greaterEq(
      input.constellation,
      2,
      dmgNode('atk', dm.skill.dmg4, 'skill', {
        premod: { enemyDefIgn_: nodeC6 },
      })
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    tenkoDmg: dmgNode('atk', dm.burst.tenkoDmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      equal(
        condLockRevelation,
        'on',
        unequal(
          condLockStellarRadianceSc,
          'on',
          customDmgNode(
            prod(percent(dm.passive1.dmg), input.total.atk),
            'elemental'
          )
        )
      )
    ),
    stellarDmg: greaterEq(
      input.asc,
      1,
      equal(
        condLockRevelation,
        'on',
        equal(
          condLockStellarRadianceSc,
          'on',
          stellarDmgNode(
            percent(dm.passive1.stellarDmg),
            'atk',
            'stellarconduct',
            'electro'
          )
        )
      )
    ),
  },
  passive2: {
    nodeAsc4: greaterEq(
      input.asc,
      4,
      prod(input.total.eleMas, percent(dm.passive2.eleMas_dmg_, { fixed: 2 }))
    ),
  },
  lockedPassive: {
    dmg1: equal(
      condLockRevelation,
      'on',
      lessThan(
        input.constellation,
        2,
        dmgNode('atk', dm.skill.dmg1, 'skill', {
          premod: {
            skill_dmgInc: nodeLk_dmgInc,
          },
        })
      )
    ),
    dmg2: equal(
      condLockRevelation,
      'on',
      dmgNode('atk', dm.skill.dmg2, 'skill', {
        premod: {
          enemyDefIgn_: nodeC6,

          skill_dmgInc: nodeLk_dmgInc,
        },
      })
    ),
    dmg3: equal(
      condLockRevelation,
      'on',
      dmgNode('atk', dm.skill.dmg3, 'skill', {
        premod: {
          enemyDefIgn_: nodeC6,

          skill_dmgInc: nodeLk_dmgInc,
        },
      })
    ),
    dmg4: equal(
      condLockRevelation,
      'on',
      greaterEq(
        input.constellation,
        2,
        dmgNode('atk', dm.skill.dmg4, 'skill', {
          premod: {
            enemyDefIgn_: nodeC6,

            skill_dmgInc: nodeLk_dmgInc,
          },
        })
      )
    ),
    dmg: equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadianceSc,
        'on',
        stellarDmgNode(
          percent(dm.lockedPassive.stellarDmg),
          'atk',
          'stellarconduct',
          'electro'
        )
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      skillBoost: nodeC3,
      burstBoost: nodeC5,
      burst_dmg_: nodeC4_burst_dmg_,
      stellarconduct_critDMG_: nodeC6_stellarconduct_critDMG_,
    },
    total: {
      skill_dmg_: dmgFormulas.passive2.nodeAsc4,
    },
    teamBuff: {
      premod: {
        electro_dmg_: nodeC4,
        stellarconduct_dmg_: nodeC1_stellarconduct_dmg_,
        eleMas: nodeC2_eleMas,
      },
    },
    flags: {
      radiance: equalStr(condLockStellarRadianceSc, 'on', 'sc'),
    },
  },
  {
    teamBuff: {
      premod: {
        electro_dmg_: nodeC1_electro_dmg_,
      },
    },
  }
)
