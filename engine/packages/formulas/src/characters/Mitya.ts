import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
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
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Mitya' satisfies CharacterKey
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
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  gradient: {
    // Special Charged Attack: Gradient Detonation (ATK)
    dmg: skillParam_gen.auto[a++],
    // Per Gradient Beacon consumed, Stellar-Conduct DMG (EM)
    stellarDmg: skillParam_gen.auto[a++],
  },
  skill: {
    tapDmg: skillParam_gen.skill[s++],
    holdDmg: skillParam_gen.skill[s++],
    steadyCoreDmg: skillParam_gen.skill[s++], // ATK
    steadyConsumeDmg: skillParam_gen.skill[s++], // EM, Stellar-Conduct
    steadyDetonateDmg: skillParam_gen.skill[s++], // EM per beacon, Stellar-Conduct
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    atkDmg: skillParam_gen.burst[b++],
    emDmg: skillParam_gen.burst[b++],
    beacons: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    eleMasPerBeacon: skillParam_gen.passive1[0][0],
  },
  passive2: {
    critRate_: skillParam_gen.passive2[0][0],
  },
  passive3: {
    baseDmgPerEm: skillParam_gen.passive3![0][0],
    maxBaseDmg: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    critDMG_: skillParam_gen.constellation1[0],
    energyRegen: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
  },
  constellation2: {
    enemyRes_: skillParam_gen.constellation2[0],
    steadyEleMas: skillParam_gen.constellation2[1],
    overloadEleMas: skillParam_gen.constellation2[2],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
  },
  constellation6: {
    beaconChance: skillParam_gen.constellation6[0],
    stellarconduct_specialDmg_: skillParam_gen.constellation6[1],
    steadyDmgInc: skillParam_gen.constellation6[2],
  },
} as const
export const C1_MAX_BEACONS = 5

// Detection Core state. Undefined means no Detection Core is on the field.
export const [condCorePath, condCore] = cond(key, 'detectionCore')
export const coreActive = unequal(condCore, undefined, 1)

// Number of Gradient Beacons Mitya currently has (A1 EM, C2/C1 context)
export const gradientBeacons = 'gradientBeacons'
export const [condBeaconsPath, condBeacons] = cond(key, gradientBeacons)
export const beaconsArr = range(1, C1_MAX_BEACONS)
export const beaconCount = lookup(
  condBeacons,
  objKeyMap(beaconsArr, (n) => constant(n)),
  naught
)

// A4 CRIT Rate stacks
export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
export const a4StacksArr = range(1, 4)

// Inside Polestar Field: Radiance: Stellar-Conduct
export const [condA0RadiancePath, condA0Radiance] = cond(
  key,
  'a0StellarRadianceSc'
)

// A1: Steady State core, all party members gain EM per Gradient Beacon
export const a1Steady_eleMasDisp = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(condCore, 'steady', prod(dm.passive1.eleMasPerBeacon, beaconCount))
  ),
  { path: 'eleMas', isTeamBuff: true }
)

// A4: CRIT Rate per stack
export const a4_critRate_ = greaterEq(
  input.asc,
  4,
  lookup(
    condA4Stacks,
    objKeyMap(a4StacksArr, (n) => percent(dm.passive2.critRate_ * n)),
    naught
  )
)

// A0 (Stellar Jubilee): Base Stellar-Conduct DMG increase from Mitya's EM
export const a0_stellarconduct_baseDmg_ = infoMut(
  min(
    prod(percent(dm.passive3.baseDmgPerEm), input.total.eleMas),
    percent(dm.passive3.maxBaseDmg)
  ),
  { path: 'stellarconduct_baseDmg_', isTeamBuff: true }
)

// C1: active character CRIT DMG while Detection Core is present
export const c1_critDMG_disp = greaterEq(
  input.constellation,
  1,
  equal(coreActive, 1, percent(dm.constellation1.critDMG_)),
  { path: 'critDMG_', isTeamBuff: true }
)
const c1_critDMG_ = equal(input.activeCharKey, target.charKey, c1_critDMG_disp)

// C2: Cryo/Electro RES shred while Detection Core is present (opponents in Polestar Field)
export const c2_cryo_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(coreActive, 1, percent(-dm.constellation2.enemyRes_))
)
export const c2_electro_enemyRes_ = infoMut(
  { ...c2_cryo_enemyRes_ },
  { path: 'electro_enemyRes_' }
)

// C2: Steady -> all party EM; Overloaded -> active character EM
export const c2Steady_eleMasDisp = greaterEq(
  input.constellation,
  2,
  equal(condCore, 'steady', dm.constellation2.steadyEleMas),
  { path: 'eleMas', isTeamBuff: true }
)
export const c2Overload_eleMasDisp = greaterEq(
  input.constellation,
  2,
  equal(condCore, 'overloaded', dm.constellation2.overloadEleMas),
  { path: 'eleMas', isTeamBuff: true }
)
const c2Overload_eleMas = equal(
  input.activeCharKey,
  target.charKey,
  c2Overload_eleMasDisp
)
const teamEleMas = sum(
  a1Steady_eleMasDisp,
  c2Steady_eleMasDisp,
  c2Overload_eleMas
)

// C6: Stellar-Conduct DMG Elevated for all party members
export const c6_stellarconduct_specialDmg_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    percent(dm.constellation6.stellarconduct_specialDmg_)
  ),
  { path: 'stellarconduct_specialDmg_', isTeamBuff: true }
)
// C6: Steady State core deals 115% of its original DMG
const c6SteadyMult = sum(
  percent(1),
  greaterEq(input.constellation, 6, percent(dm.constellation6.steadyDmgInc))
)
// C6's 115% on the C4 strike too, unless the core is Overloaded (the game's C4 formula reads
// AS_Constellation_6_StableDamageUp with a Steady core or from a detonation)
const c6C4Mult = sum(
  percent(1),
  greaterEq(
    input.constellation,
    6,
    unequal(condCore, 'overloaded', percent(dm.constellation6.steadyDmgInc))
  )
)

const stellarTalent = (
  lvlMultiplier: number[],
  talentType: 'auto' | 'skill',
  specialMultiplier?: ReturnType<typeof sum>
) =>
  stellarDmgNode(
    subscript(input.total[`${talentType}Index`], lvlMultiplier, { unit: '%' }),
    'eleMas',
    'stellarconduct',
    'electro',
    undefined,
    specialMultiplier
  )

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    gradientDmg: dmgNode('atk', dm.gradient.dmg, 'charged'),
    gradientStellarDmg: stellarTalent(dm.gradient.stellarDmg, 'auto'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    tapDmg: dmgNode('atk', dm.skill.tapDmg, 'skill'),
    holdDmg: dmgNode('atk', dm.skill.holdDmg, 'skill'),
    steadyCoreDmg: dmgNode(
      'atk',
      dm.skill.steadyCoreDmg,
      'skill',
      undefined,
      c6SteadyMult
    ),
    steadyConsumeDmg: stellarTalent(
      dm.skill.steadyConsumeDmg,
      'skill',
      c6SteadyMult
    ),
    steadyDetonateDmg: stellarTalent(
      dm.skill.steadyDetonateDmg,
      'skill',
      c6SteadyMult
    ),
  },
  burst: {
    dmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.burst.atkDmg, dm.burst.emDmg],
      'burst'
    ),
  },
  passive3: {
    a0_stellarconduct_baseDmg_,
  },
  constellation4: {
    dmg: greaterEq(
      input.constellation,
      4,
      stellarDmgNode(
        percent(dm.constellation4.dmg),
        'eleMas',
        'stellarconduct',
        'electro',
        undefined,
        c6C4Mult
      )
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const autoC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    autoBoost: autoC5,
    critRate_: a4_critRate_,
  },
  teamBuff: {
    premod: {
      eleMas: teamEleMas,
      critDMG_: c1_critDMG_,
      stellarconduct_baseDmg_: a0_stellarconduct_baseDmg_,
      stellarconduct_specialDmg_: c6_stellarconduct_specialDmg_,
      cryo_enemyRes_: c2_cryo_enemyRes_,
      electro_enemyRes_: c2_electro_enemyRes_,
    },
  },
  flags: {
    radiance: equalStr(condA0Radiance, 'on', 'sc'),
  },
})
infoMut(c2_cryo_enemyRes_, { path: 'cryo_enemyRes_' })
infoMut(c2_cryo_enemyRes_, { path: 'cryo_enemyRes_' })
infoMut(c2_cryo_enemyRes_, { path: 'cryo_enemyRes_' })
