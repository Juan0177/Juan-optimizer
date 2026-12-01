import { objKeyValMap } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  max,
  min,
  naught,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'YumemizukiMizuki' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockRevelationPath, condLockRevelation] = cond(
  key,
  'lockRevelation'
)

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
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    contDmg: skillParam_gen.skill[s++],
    swirl_dmg_: skillParam_gen.skill[s++].map((v) => v / 100),
    cd: skillParam_gen.skill[s++][0],
    skillDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    stellarswirl_dmg_: skillParam_gen.skill[s++].map((v) => v / 100),
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    shockwaveDmg: skillParam_gen.burst[b++],
    hpRegenMult: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    hpRegenFlat: skillParam_gen.burst[b++],
  },
  passive2: {
    eleMas: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  lockedPassive: {
    skillContDmgInc: skillParam_gen.lockedPassive![0][0],
    cd: skillParam_gen.lockedPassive![1][0],
    eleMas: skillParam_gen.lockedPassive![2][0],
    ssDmg: skillParam_gen.lockedPassive![3][0],
  },
  constellation1: {
    swirl_dmgInc: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
    dmg: skillParam_gen.constellation1[3],
    ssDmg: skillParam_gen.constellation1[4],
    stellarswirl_dmgInc: skillParam_gen.constellation1[5],
  },
  constellation2: {
    phec_dmg_: skillParam_gen.constellation2[0],
    eleRes_: -skillParam_gen.constellation2[1],
  },
  constellation4: {
    energyRestore: skillParam_gen.constellation4[0],
    heal: skillParam_gen.constellation4[1],
  },
  constellation6: {
    swirl_critRate_: skillParam_gen.constellation6[0],
    swirl_critDMG_: 1,
    eleMasThresh: skillParam_gen.constellation6[1],
    critRate_: skillParam_gen.constellation6[2],
    critDMG_: skillParam_gen.constellation6[3],
    maxCritRate_: skillParam_gen.constellation6[4],
    maxCritDMG_: skillParam_gen.constellation6[5],
    stellarswirl_critRate_: skillParam_gen.constellation6[6],
    stellarswirl_critDMG_: skillParam_gen.constellation6[7],
  },
} as const

export const [condLockStellarRadiancePath, condLockStellarRadiance] = cond(
  key,
  'lockStellarRadiance'
)

export const [condSkillDreamPath, condSkillDream] = cond(key, 'skillDream')
export const skillDream_swirl_dmg_ = equal(
  condSkillDream,
  'on',
  equal(
    input.activeCharKey,
    key,
    prod(
      subscript(input.total.skillIndex, dm.skill.swirl_dmg_, { unit: '%' }),
      input.total.eleMas
    )
  )
)
export const skillDream_stellarswirl_dmg_ = equal(
  condSkillDream,
  'on',
  equal(
    input.activeCharKey,
    key,
    prod(
      subscript(input.total.skillIndex, dm.skill.stellarswirl_dmg_, {
        unit: '%',
      }),
      input.total.eleMas
    )
  )
)

export const [condA4PhecPath, condA4Phec] = cond(key, 'a4Phec')
export const a4Phec_eleMas = greaterEq(
  input.asc,
  4,
  equal(condA4Phec, 'on', dm.passive2.eleMas)
)

export const lockDream_eleMas = equal(
  condLockRevelation,
  'on',
  equal(
    condSkillDream,
    'on',
    equal(
      input.activeCharKey,
      key,
      prod(percent(dm.lockedPassive.eleMas), input.premod.eleMas)
    )
  )
)

export const [condC1AwaitingPath, condC1Awaiting] = cond(key, 'c1Awaiting')
export const c1Awaiting_swirl_dmgInc = greaterEq(
  input.constellation,
  1,
  equal(
    condC1Awaiting,
    'on',
    prod(percent(dm.constellation1.swirl_dmgInc), input.total.eleMas)
  )
)
export const c1Awaiting_stellarswirl_dmgInc = greaterEq(
  input.constellation,
  1,
  equal(
    condC1Awaiting,
    'on',
    prod(percent(dm.constellation1.stellarswirl_dmgInc), input.total.eleMas)
  )
)

export const c2Dream_dmg_disp = objKeyValMap(absorbableEle, (ele) => [
  `${ele}_dmg_`,
  infoMut(
    greaterEq(
      input.constellation,
      2,
      equal(
        condSkillDream,
        'on',
        equal(
          input.activeCharKey,
          key,
          prod(percent(dm.constellation2.phec_dmg_), input.premod.eleMas)
        )
      )
    ),
    { path: `${ele}_dmg_`, isTeamBuff: true }
  ),
])
const c2Dream_dmg_ = objKeyValMap(absorbableEle, (ele) => [
  `${ele}_dmg_`,
  unequal(target.charKey, key, c2Dream_dmg_disp[`${ele}_dmg_`]),
])
export const c2Dream_res_ = objKeyValMap([...absorbableEle, 'anemo'], (ele) => [
  `${ele}_enemyRes_`,
  greaterEq(
    input.constellation,
    2,
    equal(
      condSkillDream,
      'on',
      equal(
        condLockRevelation,
        'on',
        equal(input.activeCharKey, key, dm.constellation2.eleRes_)
      )
    )
  ),
])

export const c6Dream_swirlCritRate_ = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillDream,
    'on',
    equal(input.activeCharKey, key, dm.constellation6.swirl_critRate_)
  )
)
export const c6Dream_swirlCritDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillDream,
    'on',
    equal(input.activeCharKey, key, dm.constellation6.swirl_critDMG_)
  )
)
export const c6Dream_stellarswirl_critRate_ = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillDream,
    'on',
    equal(input.activeCharKey, key, dm.constellation6.stellarswirl_critRate_)
  )
)
export const c6Dream_stellarswirl_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillDream,
    'on',
    equal(input.activeCharKey, key, dm.constellation6.stellarswirl_critDMG_)
  )
)
export const c6_critRate_ = greaterEq(
  input.constellation,
  6,
  equal(
    condLockRevelation,
    'on',
    max(
      naught,
      min(
        percent(dm.constellation6.maxCritRate_),
        prod(
          percent(dm.constellation6.critRate_),
          sum(input.premod.eleMas, -dm.constellation6.eleMasThresh)
        )
      )
    )
  )
)
export const c6_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condLockRevelation,
    'on',
    max(
      naught,
      min(
        percent(dm.constellation6.maxCritDMG_),
        prod(
          percent(dm.constellation6.critDMG_),
          sum(input.premod.eleMas, -dm.constellation6.eleMasThresh)
        )
      )
    )
  )
)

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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    contDmg: dmgNode('atk', dm.skill.contDmg, 'skill'),
    swirl_dmg_: skillDream_swirl_dmg_,
    stellarswirl_dmg_: skillDream_stellarswirl_dmg_,
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    shockwaveDmg: dmgNode('atk', dm.burst.shockwaveDmg, 'burst'),
    snackHeal: healNodeTalent(
      'eleMas',
      dm.burst.hpRegenMult,
      dm.burst.hpRegenFlat,
      'burst'
    ),
  },
  lockedPassive: {
    skillContDmg: equal(
      condLockRevelation,
      'on',
      dmgNode('atk', dm.skill.contDmg, 'skill', {
        premod: {
          skill_dmgInc: prod(
            percent(dm.lockedPassive.skillContDmgInc),
            input.total.eleMas
          ),
        },
      })
    ),
    skillContSsDmg: equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'ss',
        stellarDmgNode(
          percent(dm.lockedPassive.ssDmg),
          'eleMas',
          'stellarswirl',
          'anemo'
        )
      )
    ),
    lockDream_eleMas,
  },
  constellation1: {
    c1Awaiting_swirl_dmgInc,
    c1Awaiting_stellarswirl_dmgInc,
    dmg: greaterEq(
      input.constellation,
      1,
      equal(
        condLockRevelation,
        'on',
        unequal(
          condLockStellarRadiance,
          'ss',
          customDmgNode(
            prod(percent(dm.constellation1.dmg), input.total.eleMas),
            'elemental'
          )
        )
      )
    ),
    ssDmg: greaterEq(
      input.constellation,
      1,
      equal(
        condLockRevelation,
        'on',
        equal(
          condLockStellarRadiance,
          'ss',
          stellarDmgNode(
            percent(dm.constellation1.ssDmg),
            'eleMas',
            'stellarswirl',
            'anemo'
          )
        )
      )
    ),
  },
  constellation2: {
    ...c2Dream_dmg_disp,
  },
  constellation4: {
    heal: greaterEq(
      input.constellation,
      4,
      equal(
        condLockRevelation,
        'on',
        customHealNode(
          prod(percent(dm.constellation4.heal), input.total.eleMas)
        )
      )
    ),
  },
  constellation6: {
    c6_critRate_,
    c6_critDMG_,
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    eleMas: a4Phec_eleMas,
  },
  total: {
    critRate_: c6_critRate_,
    critDMG_: c6_critDMG_,
  },
  teamBuff: {
    premod: {
      swirl_dmg_: skillDream_swirl_dmg_,
      stellarswirl_dmg_: skillDream_stellarswirl_dmg_,
      swirl_dmgInc: c1Awaiting_swirl_dmgInc,
      stellarswirl_reactionDmgInc: c1Awaiting_stellarswirl_dmgInc,
      ...c2Dream_res_,
      swirl_critRate_: c6Dream_swirlCritRate_,
      swirl_critDMG_: c6Dream_swirlCritDMG_,
      stellarswirl_critRate_: c6Dream_stellarswirl_critRate_,
      stellarswirl_critDMG_: c6Dream_stellarswirl_critDMG_,
    },
    total: {
      eleMas: lockDream_eleMas,
      ...c2Dream_dmg_,
    },
  },
  flags: {
    radiance: condLockStellarRadiance,
  },
})
