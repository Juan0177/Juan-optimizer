import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  type NumNode,
  naught,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Cyno' satisfies CharacterKey
export const elementKey = 'electro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockRevelationPath, condLockRevelation] = cond(
  key,
  'lockRevelation'
)

let s = 0,
  b = 5,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], // 1
      skillParam_gen.auto[1], // 2
      skillParam_gen.auto[2], // 3x2
      // skillParam_gen.auto[3], // 3x2
      skillParam_gen.auto[4], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[5],
    stamina: skillParam_gen.auto[6][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[7],
    low: skillParam_gen.auto[8],
    high: skillParam_gen.auto[9],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    riteDmg: skillParam_gen.skill[s++],
    durationBonus: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    cdRite: skillParam_gen.skill[s++][0],
  },
  burst: {
    normal: {
      hitArr: [
        skillParam_gen.burst[0], // 1
        skillParam_gen.burst[1], // 2
        skillParam_gen.burst[2], // 3
        skillParam_gen.burst[3], // 4x2
        // skillParam_gen.burst[4], // 4x2
        skillParam_gen.burst[b++], // 5
      ],
    },
    charged: {
      dmg: skillParam_gen.burst[b++],
      stamina: skillParam_gen.burst[b++][0],
    },
    plunging: {
      dmg: skillParam_gen.burst[b++],
      low: skillParam_gen.burst[b++],
      high: skillParam_gen.burst[b++],
    },
    eleMas: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    skill_dmg_: skillParam_gen.passive1[p1++][0],
    boltDmg: skillParam_gen.passive1[p1++][0],
    boltStellarDmg: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    burst_normal_dmgInc_: skillParam_gen.passive2[p2++][0],
    bolt_dmgInc_: skillParam_gen.passive2[p2++][0],
    boltStellar_dmgInc_: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    normal_atkSpd_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    eleMas: skillParam_gen.constellation1[2],
  },
  constellation2: {
    electro_dmg_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    maxStacks: skillParam_gen.constellation2[2],
    cd: skillParam_gen.constellation2[3],
    stellarconduct_dmg_: skillParam_gen.constellation2[4],
  },
  constellation4: {
    energyRestore: skillParam_gen.constellation4[0],
    charges: skillParam_gen.constellation4[1],
    energyRestore2: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[3],
  },
} as const

export const [condLockStellarRadianceScPath, condLockStellarRadianceSc] = cond(
  key,
  'lockStellarRadianceSc'
)

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurst_eleMas = equal(condAfterBurst, 'on', dm.burst.eleMas)

export const [condA1JudicationPath, condA1Judication] = cond(
  key,
  'a1Judication'
)
export const a1Judication_soulfarer_dmg_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(condA1Judication, 'on', dm.passive1.skill_dmg_)
  ),
  { unit: '%' }
)

const a4_burstNormal_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.burst_normal_dmgInc_), input.total.eleMas)
)
const a4_bolt_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.bolt_dmgInc_), input.total.eleMas)
)
const a4_boltStellar_dmgInc = greaterEq(
  input.asc,
  4,
  equal(
    condLockRevelation,
    'on',
    equal(
      condLockStellarRadianceSc,
      'on',
      prod(percent(dm.passive2.boltStellar_dmgInc_), input.total.eleMas)
    )
  )
)

export const [condC1TogetherPath, condC1Together] = cond(key, 'c1Together')
const togetherHolder = (node: NumNode) =>
  sum(
    equal(
      input.activeCharKey,
      target.charKey,
      equal(condC1Together, 'on', node)
    ),
    equal(condC1Together, target.charKey, node)
  )
export const c1Together_eleMasValue = greaterEq(
  input.constellation,
  1,
  equal(condLockRevelation, 'on', dm.constellation1.eleMas)
)
const c1Together_eleMas = togetherHolder(c1Together_eleMasValue)

export const c2NormHitStacksArr = range(1, dm.constellation2.maxStacks)
export const [condC2NormHitStacksPath, condC2NormHitStacks] = cond(
  key,
  'c2NormHitStacks'
)
export const c2_electro_dmg_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2NormHitStacks,
    Object.fromEntries(
      c2NormHitStacksArr.map((stack) => [
        stack,
        prod(percent(dm.constellation2.electro_dmg_), stack),
      ])
    ),
    naught
  )
)

export const c2TeamHitStacksArr = range(1, 5)
export const [condC2TeamHitPath, condC2TeamHit] = cond(key, 'c2TeamHit')
export const c2TeamHit_stellarconduct_dmg_value = greaterEq(
  input.constellation,
  2,
  equal(
    condLockRevelation,
    'on',
    prod(
      lookup(
        condC2TeamHit,
        objKeyMap(c2TeamHitStacksArr, (stack) => constant(stack)),
        naught
      ),
      percent(dm.constellation2.stellarconduct_dmg_)
    )
  )
)
const c2TeamHit_stellarconduct_dmg_ = togetherHolder(
  c2TeamHit_stellarconduct_dmg_value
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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill', {
      premod: { skill_dmg_: a1Judication_soulfarer_dmg_ },
    }),
    riteDmg: dmgNode('atk', dm.skill.riteDmg, 'skill', {
      premod: { skill_dmg_: a1Judication_soulfarer_dmg_ },
    }),
  },
  burst: {
    ...Object.fromEntries(
      dm.burst.normal.hitArr.map((arr, i) => [
        `normal_${i}`,
        customDmgNode(
          prod(
            subscript(input.total.burstIndex, arr, { unit: '%' }),
            input.total.atk
          ),
          'normal',
          {
            hit: { ele: constant(elementKey) },
            premod: { normal_dmgInc: a4_burstNormal_dmgInc },
          }
        ),
      ])
    ),
    charged: customDmgNode(
      prod(
        subscript(input.total.burstIndex, dm.burst.charged.dmg, { unit: '%' }),
        input.total.atk
      ),
      'charged',
      { hit: { ele: constant(elementKey) } }
    ),
    ...Object.fromEntries(
      Object.entries(dm.burst.plunging).map(([key, value]) => [
        `plunging_${key}`,
        customDmgNode(
          prod(
            subscript(input.total.burstIndex, value, { unit: '%' }),
            input.total.atk
          ),
          key === 'dmg' ? 'plunging_collision' : 'plunging_impact',
          { hit: { ele: constant(elementKey) } }
        ),
      ])
    ),
  },
  passive1: {
    boltDmg: greaterEq(
      input.asc,
      1,
      customDmgNode(
        prod(percent(dm.passive1.boltDmg), input.total.atk),
        'skill',
        {
          hit: { ele: constant(elementKey) },
          premod: { skill_dmgInc: a4_bolt_dmgInc },
        }
      )
    ),
    boltStellarDmg: greaterEq(
      input.asc,
      1,
      equal(
        condLockRevelation,
        'on',
        equal(
          condLockStellarRadianceSc,
          'on',
          stellarDmgNode(
            percent(dm.passive1.boltStellarDmg),
            'atk',
            'stellarconduct',
            'electro',
            {
              premod: {
                stellarconduct_dmgInc: a4_boltStellar_dmgInc,
              },
            }
          )
        )
      )
    ),
  },
  passive2: {
    burstNormalDmgInc: a4_burstNormal_dmgInc,
    boltDmgInc: a4_bolt_dmgInc,
    a4_boltStellar_dmgInc,
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    eleMas: afterBurst_eleMas,
    electro_dmg_: c2_electro_dmg_,
  },
  teamBuff: {
    premod: {
      eleMas: c1Together_eleMas,
      stellarconduct_dmg_: c2TeamHit_stellarconduct_dmg_,
    },
  },
  flags: {
    radiance: equalStr(condLockStellarRadianceSc, 'on', 'sc'),
  },
})
