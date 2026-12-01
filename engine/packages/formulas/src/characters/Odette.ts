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
  greaterEq,
  infoMut,
  input,
  lookup,
  max,
  min,
  naught,
  one,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { any, cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  stellarTalentDmgNode,
} from './dataUtil'

export const key = 'Odette' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 5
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
    skillDmg: skillParam_gen.skill[s++],
    codaDotDmg: skillParam_gen.skill[s++],
    codaStellarconductDmg: skillParam_gen.skill[s++],
    codaStellarswirlDmg: skillParam_gen.skill[s++],
    plumeDmg: skillParam_gen.skill[s++],
    plumeStellarconductDmg: skillParam_gen.skill[s++],
    plumeStellarswirlDmg: skillParam_gen.skill[s++],
    wingDmg: skillParam_gen.skill[s++],
    wingStellarconductDmg: skillParam_gen.skill[s++],
    wingStellarswirlDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    codaCd: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    slashDmg: skillParam_gen.burst[b++], // x3
    finalDmg: skillParam_gen.burst[b++],
    stellar_dmg_: skillParam_gen.burst[b++],
    snowDuration: skillParam_gen.burst[b++][0],
    soloDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    stackGain: skillParam_gen.passive1[0][0],
    stellar_dmg_: skillParam_gen.passive1[1][0],
    stackLoss: skillParam_gen.passive1[2][0],
  },
  passive2: {
    atkThresh: skillParam_gen.passive2[0][0],
    stellar_mult_: skillParam_gen.passive2[1][0],
    max_stellar_mult_: skillParam_gen.passive2[2][0],
  },
  passive3: {
    base_stellar_dmg_: skillParam_gen.passive3![0][0],
    maxBase_stellar_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    stackGain: skillParam_gen.constellation1[0],
    stackLoss: skillParam_gen.constellation1[1],
    four: skillParam_gen.constellation1[2],
    stellarconduct_dmg: skillParam_gen.constellation1[3],
    stellarswirl_dmg: skillParam_gen.constellation1[4],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    ele_enemyRes_: -skillParam_gen.constellation2[1],
  },
  constellation4: {
    stellarconduct_dmg: skillParam_gen.constellation4[0],
    stellarswirl_dmg: skillParam_gen.constellation4[1],
    cd: skillParam_gen.constellation4[2],
    stellar_dmg_: skillParam_gen.constellation4[3],
  },
  constellation6: {
    team_stellar_specialDmg_: skillParam_gen.constellation6[0],
    self_stellar_specialDmg_: skillParam_gen.constellation6[1],
  },
} as const

export const a0_stellarconduct_baseDmg_ = min(
  prod(percent(dm.passive3.base_stellar_dmg_), input.total.atk, 1 / 100),
  percent(dm.passive3.maxBase_stellar_dmg_)
)
export const a0_stellarswirl_baseDmg_ = { ...a0_stellarconduct_baseDmg_ }

export const [condA0StellarRadiancePath, condA0StellarRadiance] = cond(
  key,
  'a0StellarRadiance'
)
const isRadianceScOrNotRadiance = any(
  1,
  equal(condA0StellarRadiance, 'sc', 1),
  equal(condA0StellarRadiance, undefined, 1)
)

export const [condBurstPath, condBurst] = cond(key, 'burst')
const burst_stellar_dmg_ = equal(
  condBurst,
  'on',
  subscript(input.total.burstIndex, dm.burst.stellar_dmg_, { unit: '%' })
)
export const burst_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [`${k}_dmg_`, { ...burst_stellar_dmg_ }]
)

const maxSplendor = dm.passive1.stackGain + dm.constellation1.stackGain
export const a1TeamSplendorMaxArr = range(0, maxSplendor)
export const [condA1TeamSplendorPath, condA1TeamSplendor] = cond(
  key,
  'a1TeamSplendor'
)
const a1TeamSplendor = lookup(
  condA1TeamSplendor,
  objKeyMap(a1TeamSplendorMaxArr, (stack) =>
    stack <= dm.passive1.stackGain
      ? constant(stack)
      : greaterEq(input.constellation, 1, stack)
  ),
  naught
)
export const a1TeamSplendor_stellar_dmg_disp = greaterEq(
  input.asc,
  1,
  prod(a1TeamSplendor, percent(dm.passive1.stellar_dmg_))
)
const a1TeamSplendor_stellar_dmg_ = unequal(
  target.charKey,
  key,
  a1TeamSplendor_stellar_dmg_disp
)
const a1TeamSplendor_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [`${k}_dmg_`, { ...a1TeamSplendor_stellar_dmg_ }]
)

const a1SelfSplendor = unequal(
  condA1TeamSplendor,
  undefined,
  threshold(
    input.constellation,
    6,
    maxSplendor,
    sum(
      threshold(input.constellation, 1, maxSplendor, dm.passive1.stackGain),
      prod(-1, a1TeamSplendor)
    )
  )
)
const a1SelfSplendor_stellar_dmg_ = greaterEq(
  input.asc,
  1,
  prod(a1SelfSplendor, percent(dm.passive1.stellar_dmg_))
)
export const a1SelfSplendor_stellar_dmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [`${k}_dmg_`, { ...a1SelfSplendor_stellar_dmg_ }]
)

export const a4_stellar_mult_disp = infoMut(
  greaterEq(
    input.asc,
    4,
    max(
      min(
        prod(
          sum(input.total.atk, -dm.passive2.atkThresh),
          percent(dm.passive2.stellar_mult_ / 100)
        ),
        percent(dm.passive2.max_stellar_mult_)
      ),
      0
    )
  ),
  { unit: '%', variant: 'stellarconduct', subVariant: 'cryo', pivot: true }
)
const a4_stellar_mult_ = sum(one, a4_stellar_mult_disp)

export const c2TeamSplendor_atk_disp = infoMut(
  greaterEq(
    input.constellation,
    2,
    greaterEq(
      input.asc,
      1,
      prod(a1TeamSplendor, percent(dm.constellation2.atk_))
    )
  ),
  { path: 'atk_', isTeamBuff: true }
)
const c2TeamSplendor_atk_ = unequal(
  target.charKey,
  key,
  c2TeamSplendor_atk_disp
)
export const c2SelfSplendor_atk_ = greaterEq(
  input.constellation,
  2,
  greaterEq(input.asc, 1, prod(a1SelfSplendor, percent(dm.constellation2.atk_)))
)

export const [condC2NearOpponentPath, condC2NearOpponent] = cond(
  key,
  'c2NearOpponent'
)
export const c2NearOpponent_cryo_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(
    condC2NearOpponent,
    'on',
    unequal(condA0StellarRadiance, undefined, dm.constellation2.ele_enemyRes_)
  )
)
export const c2NearOpponent_electro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(
    condC2NearOpponent,
    'on',
    equal(condA0StellarRadiance, 'sc', dm.constellation2.ele_enemyRes_)
  )
)
export const c2NearOpponent_anemo_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(
    condC2NearOpponent,
    'on',
    equal(condA0StellarRadiance, 'ss', dm.constellation2.ele_enemyRes_)
  )
)

export const c4Burst_stellar_dmg_disp = greaterEq(
  input.constellation,
  4,
  equal(
    condBurst,
    'on',
    prod(burst_stellar_dmg_, percent(dm.constellation4.stellar_dmg_))
  )
)
const c4Burst_stellar_dmg_ = unequal(
  target.charKey,
  key,
  c4Burst_stellar_dmg_disp
)
const c4Burst_stellar_dmg_obj = objKeyValMap(allStellarReactionKeys, (k) => [
  `${k}_dmg_`,
  { ...c4Burst_stellar_dmg_ },
])

// C6: "characters affected by Marvelous Splendor": Odette always holds hers at C6; the others
// only once they have received at least one stack.
const c6Team_stellar_specialDmg_ = greaterEq(
  input.constellation,
  6,
  unequal(
    condA1TeamSplendor,
    undefined,
    compareEq(
      target.charKey,
      key,
      dm.constellation6.team_stellar_specialDmg_,
      greaterEq(a1TeamSplendor, 1, dm.constellation6.team_stellar_specialDmg_)
    )
  )
)
export const c6Team_stellar_specialDmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c6Team_stellar_specialDmg_ }]
)
// C6's additional 20% for Odette sits in her own Marvelous Splendor modifiers (dump
// Avatar_Odette_PermanentSkill_1, Talent1_HuaCai_OnSelf_1..6: EffectFactor = C6_DamagePerLayer_Self
// + C6_DamagePerLayer_Other), so it needs her stacks: only while her Dance Double is out.
const c6Self_stellar_specialDmg_ = greaterEq(
  input.constellation,
  6,
  unequal(
    condA1TeamSplendor,
    undefined,
    dm.constellation6.self_stellar_specialDmg_
  )
)
export const c6Self_stellar_specialDmg_obj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [`${k}_specialDmg_`, { ...c6Self_stellar_specialDmg_ }]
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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    codaDotDmg: dmgNode('atk', dm.skill.codaDotDmg, 'skill'),
    codaStellarconductDmg: equal(
      isRadianceScOrNotRadiance,
      1,
      stellarTalentDmgNode(
        'atk',
        dm.skill.codaStellarconductDmg,
        'skill',
        'stellarconduct',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
    codaStellarswirlDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarTalentDmgNode(
        'atk',
        dm.skill.codaStellarswirlDmg,
        'skill',
        'stellarswirl',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
    plumeDmg: dmgNode('atk', dm.skill.plumeDmg, 'skill'),
    plumeStellarconductDmg: equal(
      condA0StellarRadiance,
      'sc',
      stellarTalentDmgNode(
        'atk',
        dm.skill.plumeStellarconductDmg,
        'skill',
        'stellarconduct',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
    plumeStellarswirlDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarTalentDmgNode(
        'atk',
        dm.skill.plumeStellarswirlDmg,
        'skill',
        'stellarswirl',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
    wingDmg: dmgNode('atk', dm.skill.wingDmg, 'skill'),
    wingStellarconductDmg: equal(
      condA0StellarRadiance,
      'sc',
      stellarTalentDmgNode(
        'atk',
        dm.skill.wingStellarconductDmg,
        'skill',
        'stellarconduct',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
    wingStellarswirlDmg: equal(
      condA0StellarRadiance,
      'ss',
      stellarTalentDmgNode(
        'atk',
        dm.skill.wingStellarswirlDmg,
        'skill',
        'stellarswirl',
        'cryo',
        undefined,
        a4_stellar_mult_
      )
    ),
  },
  burst: {
    slashDmg: dmgNode('atk', dm.burst.slashDmg, 'burst'),
    finalDmg: dmgNode('atk', dm.burst.finalDmg, 'burst'),
  },
  passive2: { a4_stellar_mult_disp },
  passive3: {
    a0_stellarconduct_baseDmg_,
    a0_stellarswirl_baseDmg_,
  },
  constellation1: {
    stellarconduct_dmg: greaterEq(
      input.constellation,
      1,
      equal(
        isRadianceScOrNotRadiance,
        1,
        stellarDmgNode(
          percent(dm.constellation1.stellarconduct_dmg),
          'atk',
          'stellarconduct',
          'cryo',
          undefined,
          a4_stellar_mult_
        )
      )
    ),
    stellarswirl_dmg: greaterEq(
      input.constellation,
      1,
      equal(
        condA0StellarRadiance,
        'ss',
        stellarDmgNode(
          percent(dm.constellation1.stellarswirl_dmg),
          'atk',
          'stellarswirl',
          'cryo',
          undefined,
          a4_stellar_mult_
        )
      )
    ),
  },
  constellation4: {
    stellarconduct_dmg: greaterEq(
      input.constellation,
      4,
      equal(
        isRadianceScOrNotRadiance,
        1,
        stellarDmgNode(
          percent(dm.constellation4.stellarconduct_dmg),
          'atk',
          'stellarconduct',
          'cryo',
          undefined,
          a4_stellar_mult_
        )
      )
    ),
    stellarswirl_dmg: greaterEq(
      input.constellation,
      4,
      equal(
        condA0StellarRadiance,
        'ss',
        stellarDmgNode(
          percent(dm.constellation4.stellarswirl_dmg),
          'atk',
          'stellarswirl',
          'cryo',
          undefined,
          a4_stellar_mult_
        )
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      skillBoost: skillC3,
      burstBoost: burstC5,
      ...burst_stellar_dmg_obj,
      atk_: c2SelfSplendor_atk_,
      ...c6Self_stellar_specialDmg_obj,
    },
    teamBuff: {
      premod: {
        stellarconduct_baseDmg_: a0_stellarconduct_baseDmg_,
        stellarswirl_baseDmg_: a0_stellarswirl_baseDmg_,
        ...a1TeamSplendor_stellar_dmg_obj,
        atk_: c2TeamSplendor_atk_,
        cryo_enemyRes_: c2NearOpponent_cryo_enemyRes_,
        electro_enemyRes_: c2NearOpponent_electro_enemyRes_,
        anemo_enemyRes_: c2NearOpponent_anemo_enemyRes_,
        ...c6Team_stellar_specialDmg_obj,
      },
    },
    flags: {
      radiance: condA0StellarRadiance,
    },
  },
  {
    premod: {
      ...a1SelfSplendor_stellar_dmg_obj,
    },
    teamBuff: {
      premod: {
        ...c4Burst_stellar_dmg_obj,
      },
    },
  }
)
infoMut(dmgFormulas.burst.slashDmg, { multi: 3 })
