import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  one,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Sandrone' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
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
    sweepDmg: skillParam_gen.auto[a++],
    beamDmg: skillParam_gen.auto[a++],
    beamStellarDmg: skillParam_gen.auto[a++],
    beamSsDmg: skillParam_gen.auto[skillParam_gen.auto.length - 1],
    overdriveDmg: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    prismDmg: skillParam_gen.skill[s++],
    prismStellarDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    prismSsDmg: skillParam_gen.skill[s++],
  },
  burst: {
    bombardDmg: skillParam_gen.burst[b++], // x3
    rayDmg: skillParam_gen.burst[b++],
    rayStellarDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    raySsDmg: skillParam_gen.burst[b++],
  },
  passive1: {
    prismAddlMult: skillParam_gen.passive1[0][0],
    rayAddlMult: skillParam_gen.passive1[1][0],
  },
  passive2: {
    eleMas: skillParam_gen.passive2[0][0],
    maxEleMas: skillParam_gen.passive2[1][0],
  },
  passive3: {
    base_stellarconduct_dmg_: skillParam_gen.passive3![0][0],
    maxBase_stellarconduct_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    stellarconduct_dmg_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    beam_critDMG_: skillParam_gen.constellation2[0],
    beamStack_critDMG_: skillParam_gen.constellation2[1],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
    ssDmg: skillParam_gen.constellation4[2],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    dmg2: skillParam_gen.constellation6[1],
    stellarconduct_specialDmg_: skillParam_gen.constellation6[2],
    ssDmg: skillParam_gen.constellation6[3],
  },
} as const

export const a0_stellarconduct_baseDmg_ = min(
  prod(percent(dm.passive3.base_stellarconduct_dmg_), input.total.atk, 1 / 100),
  percent(dm.passive3.maxBase_stellarconduct_dmg_)
)
export const a0_stellarswirl_baseDmg_ = min(
  prod(percent(dm.passive3.base_stellarconduct_dmg_), input.total.atk, 1 / 100),
  percent(dm.passive3.maxBase_stellarconduct_dmg_)
)
export const [condA0StellarRadiancePath, condA0StellarRadiance] = cond(
  key,
  'a0StellarRadianceSc'
)

export const [condA1DecodingPath, condA1Decoding] = cond(key, 'a1Decoding')
export const a1Decoding_prism_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.asc,
      1,
      equal(condA1Decoding, 'on', percent(dm.passive1.prismAddlMult))
    )
  ),
  { unit: '%', pivot: true }
)

export const [condA1TacticsPath, condA1Tactics] = cond(key, 'a1Tactics')
export const a1TacticsArr = range(1, 10)
export const a1Decoding_ray_mult_ = sum(
  one,
  greaterEq(
    input.asc,
    1,
    equal(
      condA1Decoding,
      'on',
      prod(
        percent(dm.passive1.rayAddlMult),
        lookup(
          condA1Tactics,
          objKeyMap(a1TacticsArr, (stack) => constant(stack)),
          naught
        )
      )
    )
  )
)

export const a4EleMas = greaterEq(
  input.asc,
  4,
  min(prod(input.premod.atk, dm.passive2.eleMas), dm.passive2.maxEleMas)
)

export const [condC1DecodingPath, condC1Decoding] = cond(key, 'c1Decoding')
export const c1Decoding_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_dmg_`,
    greaterEq(
      input.constellation,
      1,
      equal(
        condC1Decoding,
        'on',
        percent(dm.constellation1.stellarconduct_dmg_)
      )
    ),
  ]
)

export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
export const c2StacksArr = range(1, 3)
// Both parts need Radiance: Stellar Glimmer (game text; kqmsim's c2 mod is off without radiance)
export const c2Stacks_beam_critDMG1_ = greaterEq(
  input.constellation,
  2,
  unequal(
    condA0StellarRadiance,
    undefined,
    percent(dm.constellation2.beam_critDMG_)
  )
)
export const c2Stacks_beam_critDMG2_ = greaterEq(
  input.constellation,
  2,
  unequal(
    condA0StellarRadiance,
    undefined,
    lookup(
      condC2Stacks,
      objKeyMap(c2StacksArr, (stack) =>
        percent(dm.constellation2.beamStack_critDMG_ * stack)
      ),
      naught
    )
  )
)

export const c6_stellar_specialDmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_specialDmg_`,
    greaterEq(
      input.constellation,
      6,
      percent(dm.constellation6.stellarconduct_specialDmg_)
    ),
  ]
)

const beamAddl = {
  ...hitEle.cryo,
  premod: {
    critDMG_: sum(c2Stacks_beam_critDMG1_, c2Stacks_beam_critDMG2_),
  },
}

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    sweepDmg: dmgNode('atk', dm.charged.sweepDmg, 'charged', hitEle.cryo),
    beamDmg: dmgNode('atk', dm.charged.beamDmg, 'charged', beamAddl),
    beamStellarDmg: equal(
      condA0StellarRadiance,
      'on',
      stellarDmgNode(
        subscript(input.total.autoIndex, dm.charged.beamStellarDmg, {
          unit: '%',
        }),
        'atk',
        'stellarconduct',
        'cryo',
        beamAddl
      )
    ),
    beamSsDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarDmgNode(
        subscript(input.total.autoIndex, dm.charged.beamSsDmg, {
          unit: '%',
        }),
        'atk',
        'stellarswirl',
        'cryo',
        beamAddl
      )
    ),
    overdriveDmg: dmgNode(
      'atk',
      dm.charged.overdriveDmg,
      'charged',
      hitEle.cryo
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    prismDmg1: dmgNode('atk', dm.skill.prismDmg, 'skill'),
    prismDmg2: dmgNode(
      'atk',
      dm.skill.prismDmg,
      'skill',
      undefined,
      a1Decoding_prism_mult_
    ),
    prismStellarDmg: equal(
      condA0StellarRadiance,
      'on',
      stellarDmgNode(
        subscript(input.total.skillIndex, dm.skill.prismStellarDmg, {
          unit: '%',
        }),
        'atk',
        'stellarconduct',
        'cryo',
        undefined,
        a1Decoding_prism_mult_
      )
    ),
    prismSsDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarDmgNode(
        subscript(input.total.skillIndex, dm.skill.prismSsDmg, {
          unit: '%',
        }),
        'atk',
        'stellarswirl',
        'cryo',
        undefined,
        a1Decoding_prism_mult_
      )
    ),
  },
  burst: {
    bombardDmg: dmgNode('atk', dm.burst.bombardDmg, 'burst'),
    rayDmg: dmgNode('atk', dm.burst.rayDmg, 'burst'),
    rayStellarDmg: equal(
      condA0StellarRadiance,
      'on',
      stellarDmgNode(
        subscript(input.total.burstIndex, dm.burst.rayStellarDmg, {
          unit: '%',
        }),
        'atk',
        'stellarconduct',
        'cryo',
        undefined,
        a1Decoding_ray_mult_
      )
    ),
    raySsDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarDmgNode(
        subscript(input.total.burstIndex, dm.burst.raySsDmg, {
          unit: '%',
        }),
        'atk',
        'stellarswirl',
        'cryo',
        undefined,
        a1Decoding_ray_mult_
      )
    ),
  },
  passive3: {
    a0_stellarconduct_baseDmg_,
    a0_stellarswirl_baseDmg_,
  },
  constellation4: {
    dmg: equal(
      condA0StellarRadiance,
      'on',
      greaterEq(
        input.constellation,
        4,
        stellarDmgNode(
          percent(dm.constellation4.dmg),
          'atk',
          'stellarconduct',
          'cryo'
        )
      )
    ),
    ssDmg: equal(
      condA0StellarRadiance,
      'ss',
      greaterEq(
        input.constellation,
        4,
        stellarDmgNode(
          percent(dm.constellation4.ssDmg),
          'atk',
          'stellarswirl',
          'cryo'
        )
      )
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'elemental',
        hitEle.cryo
      )
    ),
    dmg2: greaterEq(
      input.constellation,
      6,
      equal(
        condA0StellarRadiance,
        'on',
        stellarDmgNode(
          percent(dm.constellation6.dmg2),
          'atk',
          'stellarconduct',
          'cryo',
          beamAddl
        )
      )
    ),
    ssDmg: greaterEq(
      input.constellation,
      6,
      equal(
        condA0StellarRadiance,
        'ss',
        stellarDmgNode(
          percent(dm.constellation6.ssDmg),
          'atk',
          'stellarswirl',
          'cryo',
          beamAddl
        )
      )
    ),
  },
}
export const autoC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    autoBoost: autoC3,
    burstBoost: burstC5,
    ...c6_stellar_specialDmg_obj,
  },
  total: {
    eleMas: a4EleMas,
  },
  teamBuff: {
    premod: {
      stellarconduct_baseDmg_: a0_stellarconduct_baseDmg_,
      stellarswirl_baseDmg_: a0_stellarswirl_baseDmg_,
      ...c1Decoding_stellar_dmg_obj,
    },
  },
  flags: {
    radiance: compareEq(
      condA0StellarRadiance,
      'on',
      'sc',
      equalStr(condA0StellarRadiance, 'ss', 'ss')
    ),
  },
})
infoMut(dmgFormulas.burst.bombardDmg, { multi: 3 })
