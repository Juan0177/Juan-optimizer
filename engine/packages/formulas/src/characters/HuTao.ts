import { range } from '@genshin-optimizer/common/util'
import {
  allElementWithPhyKeys,
  type CharacterKey,
  type ElementKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import {
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  max,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'HuTao' satisfies CharacterKey
export const en = enlightened(key, 'yang')
const elementKey = 'pyro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5.1
      skillParam_gen.auto[a++], // 5.2
      skillParam_gen.auto[a++], // 6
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
    activationCost: skillParam_gen.skill[s++][0],
    atkInc: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    bloodBlossomDuration: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    maxAtkInc: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    lowHpDmg: skillParam_gen.burst[b++],
    regen: skillParam_gen.burst[b++],
    lowHpRegen: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    minHp: skillParam_gen.burst[b++][0],
    singleRegen_: skillParam_gen.burst[b++],
  },
  passive1: {
    critRateInc: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    minHp: skillParam_gen.passive2[0][0],
    lowPyroDmgInc: skillParam_gen.passive2[1][0],
    midHp: skillParam_gen.passive2[2][0],
    pyroDmgInc: skillParam_gen.passive2[3][0],
    lowDuration: skillParam_gen.passive2[4][0],
  },
  lockedPassive: {
    normalMult: 1.5,
    chargedMult: 1.05,
    grandAccord_critDMG_: 0.4,
  },
  constellation1: {
    dmg_: skillParam_gen.constellation1[0],
    umbraAtk: skillParam_gen.constellation1[1],
    umbraMaxStacks: skillParam_gen.constellation1[2],
    umbraFullAtk: skillParam_gen.constellation1[3],
    umbraMaxCharged: 3,
  },
  constellation2: {
    bloodBlossomDmgInc: skillParam_gen.constellation2[0],
    // Normal / Charged Attacks 3% / 3.33%
    chargedHpDmgInc: skillParam_gen.constellation2[1],
    normalHpDmgInc: skillParam_gen.constellation2[2],
  },
  constellation4: {
    critRateInc: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    burstAtkDmgInc: skillParam_gen.constellation4[2],
  },
  constellation6: {
    minHp: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    elePhysResInc: skillParam_gen.constellation6[2],
    critRateInc: skillParam_gen.constellation6[3],
    accordMinHp: skillParam_gen.constellation6[4],
    accordCd: skillParam_gen.constellation6[5],
    accordCritRateInc: skillParam_gen.constellation6[6],
    critDMGPerCritRate: skillParam_gen.constellation6[7],
    maxCritDMG_: skillParam_gen.constellation6[8],
    fatalHeal: skillParam_gen.constellation6[9],
  },
} as const

/** Accord, in Paramita Papilio (the stance's switch) */
const accordStance = (n: NumNode) =>
  equal(en.accord, 1, equal(condAfterlife, 'on', n))

export const [condAfterlifePath, condAfterlife] = cond(
  key,
  'GuideToAfterlifeVoyage'
)
export const normalMult = sum(
  1,
  accordStance(percent(dm.lockedPassive.normalMult - 1))
)
export const chargedMult = sum(
  1,
  accordStance(percent(dm.lockedPassive.chargedMult - 1))
)
export const atk = equal(
  'on',
  condAfterlife,
  min(
    prod(subscript(input.total.skillIndex, dm.skill.atkInc), input.premod.hp),
    prod(percent(dm.skill.maxAtkInc), input.base.atk)
  )
)
const infusion = equalStr('on', condAfterlife, elementKey)

export const [condA1Path, condA1] = cond(key, 'FlutterBy')
export const critRateTeam_1Disp = greaterEq(
  input.asc,
  1,
  equal('on', condA1, percent(dm.passive1.critRateInc), {
    path: 'critRate_',
    isTeamBuff: true,
  })
)
const critRateTeam_1 = unequal(key, target.charKey, critRateTeam_1Disp, {
  path: 'critRate_',
  isTeamBuff: true,
})
/** Enlightened: the Enlightened members' CRIT Rate while Paramita Papilio is up (not with the after-stance one) */
export const [condA1PapilioPath, condA1Papilio] = cond(key, 'a1Papilio')
export const a1Papilio_critRate_disp = greaterEq(
  input.asc,
  1,
  equal(
    en.isEnlightened,
    1,
    equal(
      condA1Papilio,
      'on',
      unequal(condA1, 'on', percent(dm.passive1.critRateInc))
    )
  ),
  { path: 'critRate_', isTeamBuff: true }
)
const a1Papilio_critRate_ = targetEnlightened(a1Papilio_critRate_disp)

export const [condA4Path, condA4] = cond(key, 'SanguineRouge')
/** Enlightened: HP at 75% or less (not 50%): 33% */
export const [condA4MidPath, condA4Mid] = cond(key, 'a4Below75')
export const pyro_dmg_ = greaterEq(
  input.asc,
  4,
  sum(
    equal(
      'on',
      condA4,
      sum(
        unequal(en.isEnlightened, 1, percent(dm.passive2.pyroDmgInc)),
        equal(en.isEnlightened, 1, percent(dm.passive2.lowPyroDmgInc))
      )
    ),
    equal(
      en.isEnlightened,
      1,
      unequal(
        condA4,
        'on',
        equal(condA4Mid, 'on', percent(dm.passive2.pyroDmgInc))
      )
    )
  )
)

export const c1_dmg_ = greaterEq(
  input.constellation,
  1,
  accordStance(percent(dm.constellation1.dmg_))
)
export const [condC1UmbraPath, condC1Umbra] = cond(key, 'c1Umbra')
export const c1UmbraStacks = range(1, dm.constellation1.umbraMaxStacks)
export const c1Umbra_charged_dmgInc = greaterEq(
  input.constellation,
  1,
  equal(
    en.accord,
    1,
    prod(
      lookup(
        condC1Umbra,
        Object.fromEntries(
          c1UmbraStacks.map((i) => [
            i,
            percent(
              i * dm.constellation1.umbraAtk +
                (i >= dm.constellation1.umbraMaxStacks
                  ? dm.constellation1.umbraFullAtk
                  : 0)
            ),
          ])
        ),
        naught
      ),
      input.total.atk
    )
  ),
  { path: 'charged_dmgInc' }
)

export const [condC2BloodBlossomPath, condC2BloodBlossom] = cond(
  key,
  'c2BloodBlossom'
)
const c2BloodBlossom = (hp_: number) =>
  greaterEq(
    input.constellation,
    2,
    equal(
      en.accord,
      1,
      equal(condC2BloodBlossom, 'on', prod(percent(hp_), input.total.hp))
    )
  )
export const c2_normal_dmgInc = infoMut(
  c2BloodBlossom(dm.constellation2.normalHpDmgInc),
  { path: 'normal_dmgInc' }
)
export const c2_charged_dmgInc = infoMut(
  c2BloodBlossom(dm.constellation2.chargedHpDmgInc),
  { path: 'charged_dmgInc' }
)

export const c4_burst_dmgInc = greaterEq(
  input.constellation,
  4,
  equal(
    en.isEnlightened,
    1,
    prod(percent(dm.constellation4.burstAtkDmgInc), input.total.atk)
  ),
  { path: 'burst_dmgInc' }
)

export const [condC4Path, condC4] = cond(key, 'GardenOfEternalRest')
export const critRateTeam_2Disp = greaterEq(
  input.constellation,
  4,
  equal('on', condC4, percent(dm.constellation4.critRateInc), {
    path: 'critRate_',
    isTeamBuff: true,
  })
)
const critRateTeam_2 = unequal(key, target.charKey, critRateTeam_2Disp, {
  path: 'critRate_',
  isTeamBuff: true,
})

export const [condC6Path, condC6] = cond(key, 'ButterflysEmbrace')
export const critRate_ = greaterEq(
  input.constellation,
  6,
  equal('on', condC6, percent(dm.constellation6.critRateInc))
)
/** C6 Accord: 1.5% CRIT DMG per 1% CRIT Rate above 100%, at most 150% */
export const c6_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.accord,
    1,
    equal(
      'on',
      condC6,
      min(
        prod(
          dm.constellation6.critDMGPerCritRate,
          max(sum(input.premod.critRate_, -1), 0)
        ),
        percent(dm.constellation6.maxCritDMG_)
      )
    )
  ),
  { path: 'critDMG_' }
)
export const grandAccord_critDMG_ = equal(
  en.isEnlightened,
  1,
  equal(en.grandAccord, 1, percent(dm.lockedPassive.grandAccord_critDMG_)),
  { path: 'critDMG_' }
)
export const ele_res_s = Object.fromEntries(
  allElementWithPhyKeys.map((ele) => [
    ele,
    greaterEq(
      input.constellation,
      6,
      equal('on', condC6, percent(dm.constellation6.elePhysResInc))
    ),
  ])
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', {}, normalMult),
    ])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged', {}, chargedMult),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    atk,
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    lowHpDmg: dmgNode('atk', dm.burst.lowHpDmg, 'burst'),
    regen: customHealNode(
      prod(
        input.total.hp,
        subscript(input.total.burstIndex, dm.burst.regen, { unit: '%' })
      )
    ),
    lowHpRegen: customHealNode(
      prod(
        input.total.hp,
        subscript(input.total.burstIndex, dm.burst.lowHpRegen, { unit: '%' })
      )
    ),
    // Accord: hitting a single opponent heals 200% of the amount
    regenSingle: equal(
      en.accord,
      1,
      customHealNode(
        prod(
          input.total.hp,
          subscript(input.total.burstIndex, dm.burst.regen, { unit: '%' }),
          sum(1, subscript(input.total.burstIndex, dm.burst.singleRegen_))
        )
      )
    ),
    lowHpRegenSingle: equal(
      en.accord,
      1,
      customHealNode(
        prod(
          input.total.hp,
          subscript(input.total.burstIndex, dm.burst.lowHpRegen, { unit: '%' }),
          sum(1, subscript(input.total.burstIndex, dm.burst.singleRegen_))
        )
      )
    ),
  },
  constellation2: {
    skill_dmgInc: greaterEq(
      input.constellation,
      2,
      prod(input.total.hp, percent(dm.constellation2.bloodBlossomDmgInc))
    ),
  },
  constellation6: {
    fatalHeal: greaterEq(
      input.constellation,
      6,
      equal(
        en.accord,
        1,
        customHealNode(
          prod(input.total.hp, percent(dm.constellation6.fatalHeal))
        )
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
    pyro_dmg_,
    ...Object.fromEntries(
      allElementWithPhyKeys.map((ele) => [`${ele}_res_`, ele_res_s[ele]])
    ),
    critRate_,
    critDMG_: sum(c6_critDMG_, grandAccord_critDMG_),
    skill_dmgInc: dmgFormulas.constellation2.skill_dmgInc,
    normal_dmg_: c1_dmg_,
    charged_dmg_: c1_dmg_,
    normal_dmgInc: c2_normal_dmgInc,
    charged_dmgInc: sum(c1Umbra_charged_dmgInc, c2_charged_dmgInc),
    burst_dmgInc: c4_burst_dmgInc,
  },
  total: {
    atk,
  },
  teamBuff: {
    premod: {
      critRate_: sum(critRateTeam_1, critRateTeam_2, a1Papilio_critRate_),
    },
  },
  infusion: {
    nonOverridableSelf: infusion,
  },
  flags: en.flags,
})
infoMut(dmgFormulas.burst.regenSingle, { variant: 'heal' })
infoMut(dmgFormulas.burst.lowHpRegenSingle, { variant: 'heal' })
infoMut(dmgFormulas.constellation6.fatalHeal, { variant: 'heal' })
