import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  lookup,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Keqing' satisfies CharacterKey
export const en = enlightened(key, 'yang')
export const elementKey = 'electro' satisfies ElementKey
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
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4.1
      skillParam_gen.auto[a++], // 4.2
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1
    dmg2: skillParam_gen.auto[a++], // 2
    stamina: skillParam_gen.auto[a++][0],
    // (7.4 beta: a second "Charged Attack Stamina Cost" row, not in any text)
    stamina2: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    stiletto: skillParam_gen.skill[s++],
    slash: skillParam_gen.skill[s++],
    thunderclap: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    initial: skillParam_gen.burst[b++],
    slash: skillParam_gen.burst[b++],
    final: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
  },
  passive2: {
    critInc_: skillParam_gen.passive2[p2++][0],
    enerRechInc_: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
    eleMas: skillParam_gen.passive2[p2++][0],
  },
  // Enlightenment: Jademorn (no params in the game data: the numbers of its text)
  lockedPassive: {
    thunderbrandDuration: 10,
    starslashDmg: 2.8,
    autoMult: 1.15,
    skillBurstMult: 1.25,
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
    electro_dmg_: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation4: {
    duration: skillParam_gen.constellation4[0],
    atkInc: skillParam_gen.constellation4[1],
    thunderbrandDuration: skillParam_gen.constellation4[2],
    normalCharged_dmg_: skillParam_gen.constellation4[3],
    skillBurst_dmg_: skillParam_gen.constellation4[4],
  },
  constellation6: {
    electroInc: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    critDMG_: skillParam_gen.constellation6[2],
  },
} as const

/** Grand Accord: Normal and Charged Attacks deal 115% of their original DMG, Skill and Burst 125% */
const grandAccord = equal(en.isEnlightened, 1, en.grandAccord)
const autoMult = compareEq(grandAccord, 1, dm.lockedPassive.autoMult, 1)
const skillBurstMult = compareEq(
  grandAccord,
  1,
  dm.lockedPassive.skillBurstMult,
  1
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', {}, autoMult),
    ])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged', {}, autoMult),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged', {}, autoMult),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    stiletto: dmgNode('atk', dm.skill.stiletto, 'skill', {}, skillBurstMult),
    slash: dmgNode('atk', dm.skill.slash, 'skill', {}, skillBurstMult),
    thunderclap: dmgNode(
      'atk',
      dm.skill.thunderclap,
      'skill',
      {},
      skillBurstMult
    ),
  },
  burst: {
    initial: dmgNode('atk', dm.burst.initial, 'burst', {}, skillBurstMult),
    slash: dmgNode('atk', dm.burst.slash, 'burst', {}, skillBurstMult),
    final: dmgNode('atk', dm.burst.final, 'burst', {}, skillBurstMult),
  },
  // Sublime Starslash (Accord's Burst final strike, Accord's Charged Attack, C2's first strike):
  // 280% ATK Electro, Elemental Skill DMG; Grand Accord's x1.25 too (game files), as C1's blinks
  lockedPassive: {
    starslashDmg: equal(
      en.isEnlightened,
      1,
      customDmgNode(
        prod(
          percent(dm.lockedPassive.starslashDmg),
          input.total.atk,
          infoMut(skillBurstMult, { unit: '%' })
        ),
        'skill',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      // (Elemental Skill DMG: gcsim's AttackTagElementalArtHold)
      customDmgNode(
        prod(
          input.total.atk,
          dm.constellation1.dmg,
          infoMut(skillBurstMult, { unit: '%' })
        ),
        'skill',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const [condAfterRecastPath, condAfterRecast] = cond(key, 'afterRecast')
export const afterRecastInfusion = greaterEqStr(
  input.asc,
  1,
  equalStr('afterRecast', condAfterRecast, elementKey)
)

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurstCritRate_ = greaterEq(
  input.asc,
  4,
  equal('afterBurst', condAfterBurst, percent(dm.passive2.critInc_))
)
export const afterBurstEnerRech_ = { ...afterBurstCritRate_ }
export const afterBurstEleMas = greaterEq(
  input.asc,
  4,
  equal(
    en.isEnlightened,
    1,
    equal('afterBurst', condAfterBurst, dm.passive2.eleMas)
  )
)

// Enlightened C1: +15% Electro DMG for 10 s after she applies Thunderbrand
export const [condC1ThunderbrandPath, condC1Thunderbrand] = cond(
  key,
  'c1Thunderbrand'
)
export const c1Thunderbrand_electro_dmg_ = greaterEq(
  input.constellation,
  1,
  equal(
    en.isEnlightened,
    1,
    equal('on', condC1Thunderbrand, percent(dm.constellation1.electro_dmg_))
  )
)

// Enlightened C4: an off-field member's hit on a Thunderbranded opponent: her Normal and Charged
// Attack DMG +20% for 10 s; with Accord meanwhile, every Enlightened member's Skill and Burst DMG +20%
export const [condC4ThunderbrandPath, condC4Thunderbrand] = cond(
  key,
  'c4Thunderbrand'
)
export const c4Thunderbrand_normal_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(
    en.isEnlightened,
    1,
    equal(
      'on',
      condC4Thunderbrand,
      percent(dm.constellation4.normalCharged_dmg_)
    )
  )
)
export const c4Thunderbrand_charged_dmg_ = { ...c4Thunderbrand_normal_dmg_ }
export const c4Thunderbrand_skill_dmg_disp = greaterEq(
  input.constellation,
  4,
  equal(
    en.accord,
    1,
    equal('on', condC4Thunderbrand, percent(dm.constellation4.skillBurst_dmg_))
  )
)
export const c4Thunderbrand_burst_dmg_disp = {
  ...c4Thunderbrand_skill_dmg_disp,
}

export const [condAfterReactPath, condAfterReact] = cond(key, 'afterReact')
export const afterReactAtk_ = greaterEq(
  input.constellation,
  4,
  equal('afterReact', condAfterReact, percent(dm.constellation4.atkInc))
)

export const [condC6StackPath, condC6Stack] = cond(key, 'c6Stack')
export const c6Electro_dmg_ = greaterEq(
  input.constellation,
  6,
  prod(
    lookup(
      condC6Stack,
      objKeyMap(range(1, 4), (i) => constant(i)),
      constant(0)
    ),
    dm.constellation6.electroInc
  )
)
// Enlightened C6: each stack also +6% CRIT DMG
export const c6CritDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.isEnlightened,
    1,
    prod(
      lookup(
        condC6Stack,
        objKeyMap(range(1, 4), (i) => constant(i)),
        constant(0)
      ),
      dm.constellation6.critDMG_
    )
  )
)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    infusion: {
      overridableSelf: afterRecastInfusion,
    },
    premod: {
      skillBoost: nodeC5,
      burstBoost: nodeC3,
      critRate_: afterBurstCritRate_,
      enerRech_: afterBurstEnerRech_,
      atk_: afterReactAtk_,
      electro_dmg_: c6Electro_dmg_,
      eleMas: afterBurstEleMas,
      critDMG_: c6CritDMG_,
      normal_dmg_: c4Thunderbrand_normal_dmg_,
      charged_dmg_: c4Thunderbrand_charged_dmg_,
    },
    teamBuff: {
      premod: {
        skill_dmg_: targetEnlightened(c4Thunderbrand_skill_dmg_disp),
        burst_dmg_: targetEnlightened(c4Thunderbrand_burst_dmg_disp),
      },
    },
    flags: en.flags,
  },
  { premod: { electro_dmg_: c1Thunderbrand_electro_dmg_ } }
)
infoMut(dmgFormulas.burst.slash, { multi: 8 })
