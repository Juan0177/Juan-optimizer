import { objKeyMap, range } from '@genshin-optimizer/common/util'
import {
  allElementWithPhyKeys,
  type CharacterKey,
  type ElementKey,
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
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Somnia' satisfies CharacterKey
const elementKey = 'electro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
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
    dmg: skillParam_gen.skill[s++],
    norm_charged_dmgInc: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressDmg: skillParam_gen.burst[b++],
    eleMas_: skillParam_gen.burst[b++],
    multDotDmg: skillParam_gen.burst[b++],
    sunderDmg: skillParam_gen.burst[b++],
    addDotDmg: skillParam_gen.burst[b++],
    supernovaDmg: skillParam_gen.burst[b++],
    subDotDmg: skillParam_gen.burst[b++],
    subDmgInc: skillParam_gen.burst[b++],
    subElemRes: skillParam_gen.burst[b++],
    resDuration: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    chargedStamRed: skillParam_gen.passive1[0][0],
    chargedCastSpeed: skillParam_gen.passive1[1][0],
  },
  passive2: {
    elemas: skillParam_gen.passive2[0][0],
    stacks: skillParam_gen.passive2[1][0],
    maxElemas: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    chance: skillParam_gen.constellation1[0],
    dmg: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    energyRestore: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    cd: skillParam_gen.constellation6[2],
    critRate_: skillParam_gen.constellation6[3],
    critDMG_: skillParam_gen.constellation6[4],
    maxStacks: skillParam_gen.constellation6[5],
    duration: skillParam_gen.constellation6[6],
  },
} as const

export const [condSuperpositionPath, condSuperposition] = cond(
  key,
  'superposition'
)
const superposition_normCharged_dmgInc = equal(
  condSuperposition,
  'on',
  prod(
    subscript(input.total.skillIndex, dm.skill.norm_charged_dmgInc, {
      unit: '%',
    }),
    input.total.eleMas
  )
)

export const [condCycloneActivePath, condCycloneActive] = cond(
  key,
  'cycloneActive'
)

export const [condMultiplicationPath, condMultiplication] = cond(
  key,
  'multiplication'
)

const multiplication_infusion = equalStr(
  condCycloneActive,
  'on',
  equalStr(
    condMultiplication,
    'on',
    equalStr(
      lookup(
        target.weaponType,
        { sword: one, claymore: one, polearm: one },
        naught
      ),
      one,
      constant(elementKey)
    )
  )
)

export const [condSubtractionPath, condSubtraction] = cond(key, 'subtraction')

const subtraction_normCharged_dmgInc = equal(
  condCycloneActive,
  'on',
  equal(
    condSubtraction,
    'on',
    prod(
      subscript(input.total.burstIndex, dm.burst.subDmgInc, { unit: '%' }),
      input.total.eleMas
    )
  )
)

export const [condLessThan3Path, condLessThan3] = cond(key, 'lessThan3')
const lessThan3_eleRes_ = equal(
  condLessThan3,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.subElemRes, { unit: '%' }),
    input.total.eleMas
  )
)

export const [condA4EnemiesHitPath, condA4EnemiesHit] = cond(
  key,
  'a4EnemiesHit'
)
export const a4EnemiesArr = range(1, dm.passive2.stacks)

export const [condC1ModePath, condC1Mode] = cond(key, 'c1Mode')
export const c1ModeMult = infoMut(
  sum(
    1,
    greaterEq(
      input.constellation,
      1,
      lookup(
        condC1Mode,
        {
          average: constant(dm.constellation1.chance * dm.constellation1.dmg),
          always: constant(dm.constellation1.dmg),
        },
        naught
      )
    )
  ),
  { name: ct.ch('c1Key'), unit: '%', asConst: true }
)

export const [condC2PrimePath, condC2Prime] = cond(key, 'c2Prime')
const c2PrimeDmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    condSuperposition,
    'on',
    equal(condC2Prime, 'on', { ...superposition_normCharged_dmgInc })
  )
)

export const [condC6StacksPath, condC6Stacks] = cond(key, 'c6Stacks')
export const c6StacksArr = range(1, dm.constellation6.maxStacks)
export const c6_critRate_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6Stacks,
    objKeyMap(c6StacksArr, (stack) =>
      prod(percent(dm.constellation6.critRate_), stack)
    ),
    naught
  )
)
export const c6_critDMG_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6Stacks,
    objKeyMap(c6StacksArr, (stack) =>
      prod(percent(dm.constellation6.critDMG_), stack)
    ),
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', undefined, c1ModeMult),
    ])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged', undefined, c1ModeMult),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pressDmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    normal_dmgInc: superposition_normCharged_dmgInc,
    charged_dmgInc: { ...superposition_normCharged_dmgInc },
  },
  burst: {
    initialDmg: dmgNode('atk', dm.burst.pressDmg, 'burst'),
    multDotDmg: dmgNode('atk', dm.burst.multDotDmg, 'burst'),
    addDotDmg: dmgNode('atk', dm.burst.addDotDmg, 'burst'),
    subDotDmg: dmgNode('atk', dm.burst.subDotDmg, 'burst'),
    sunderDmg: dmgNode('eleMas', dm.burst.sunderDmg, 'burst'),
    supernovaDmg: dmgNode('eleMas', dm.burst.supernovaDmg, 'burst'),
    eleMas: equal(
      condCycloneActive,
      'on',
      prod(
        subscript(input.total.burstIndex, dm.burst.eleMas_, { unit: '%' }),
        input.premod.eleMas
      )
    ),
    sub_normal_dmgInc: subtraction_normCharged_dmgInc,
    sub_charged_dmgInc: { ...subtraction_normCharged_dmgInc },
    ...objKeyMap(allElementWithPhyKeys, (_) => ({ ...lessThan3_eleRes_ })),
  },
  passive2: {
    eleMas: greaterEq(
      input.asc,
      4,
      equal(
        condCycloneActive,
        'on',
        lookup(
          condA4EnemiesHit,
          objKeyMap(a4EnemiesArr, (stack) =>
            prod(percent(dm.passive2.elemas), stack, input.premod.eleMas)
          ),
          naught
        )
      )
    ),
  },
  constellation2: {
    normal_dmgInc: c2PrimeDmgInc,
    charged_dmgInc: { ...c2PrimeDmgInc },
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    normal_dmgInc: sum(
      dmgFormulas.skill.normal_dmgInc,
      dmgFormulas.burst.sub_normal_dmgInc,
      dmgFormulas.constellation2.normal_dmgInc
    ),
    charged_dmgInc: sum(
      dmgFormulas.skill.charged_dmgInc,
      dmgFormulas.burst.sub_charged_dmgInc,
      dmgFormulas.constellation2.charged_dmgInc
    ),
    critRate_: c6_critRate_,
    critDMG_: c6_critDMG_,
  },
  teamBuff: {
    premod: {
      ...Object.fromEntries(
        allElementWithPhyKeys.map((ele) => [
          `${ele}_enemyRes_`,
          dmgFormulas.burst[ele],
        ])
      ),
    },
    infusion: {
      team: multiplication_infusion,
    },
  },
  total: {
    eleMas: sum(dmgFormulas.burst.eleMas, dmgFormulas.passive2.eleMas),
  },
})
infoMut(dmgFormulas.skill.normal_dmgInc, { path: 'normal_dmgInc' })
infoMut(dmgFormulas.skill.charged_dmgInc, { path: 'charged_dmgInc' })
infoMut(dmgFormulas.constellation2.normal_dmgInc, { path: 'normal_dmgInc' })
infoMut(dmgFormulas.constellation2.charged_dmgInc, { path: 'charged_dmgInc' })
infoMut(dmgFormulas.burst.eleMas, { path: 'eleMas' })
infoMut(dmgFormulas.burst.sub_normal_dmgInc, { path: 'normal_dmgInc' })
infoMut(dmgFormulas.burst.sub_charged_dmgInc, { path: 'charged_dmgInc' })
