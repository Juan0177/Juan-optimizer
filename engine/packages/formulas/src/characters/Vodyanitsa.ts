import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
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
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { activeCharBuff, cond, inactiveCharBuff } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Vodyanitsa' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 4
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
    duration: skillParam_gen.skill[s++][0],
    hornDmgInterval: skillParam_gen.skill[s++][0],
    hornDmg: skillParam_gen.skill[s++],
    songHealFlat: skillParam_gen.skill[s++],
    songHealMult: skillParam_gen.skill[s++],
    songHealInterval: skillParam_gen.skill[s++][0],
    hydrocryo_enemyRes_: skillParam_gen.skill[s++].map((v) => -v),
    resDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    songDmg_: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    anemo_enemyRes_: -skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    leadStackGain: skillParam_gen.passive2[0][0],
    chorusStackGain: skillParam_gen.passive2[1][0],
    hpThresh: skillParam_gen.passive2[2][0],
    stellarswirl_dmgInc: skillParam_gen.passive2[3][0],
    hydrocryo_dmgInc: skillParam_gen.passive2[4][0],
    maxStellarswirl_dmgInc: skillParam_gen.passive2[5][0],
    maxHydrocryo_dmgInc: skillParam_gen.passive2[6][0],
  },
  constellation1: {
    atk_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    hydrocryo_critDMG_: skillParam_gen.constellation2[0],
    stellarswirl_critDMG_: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
    durationInc: skillParam_gen.constellation2[3],
  },
  constellation4: {
    hpThresh: skillParam_gen.constellation4[0],
    heal_: skillParam_gen.constellation4[1],
    hp_: skillParam_gen.constellation4[2],
    duration: skillParam_gen.constellation4[3],
    maxStacks: skillParam_gen.constellation4[4],
  },
  constellation6: {
    stellarswirl_specialDmg_: skillParam_gen.constellation6[0],
    hydrocryo_dmg_: skillParam_gen.constellation6[1],
  },
} as const

export const [condSkillHitPath, condSkillHit] = cond(key, 'skillHit')
export const skillHit_hydro_enemyRes_ = equal(
  condSkillHit,
  'on',
  subscript(input.total.skillIndex, dm.skill.hydrocryo_enemyRes_)
)
export const skillHit_cryo_enemyRes_ = { ...skillHit_hydro_enemyRes_ }

export const [condSkillSongPath, condSkillSong] = cond(key, 'skillSong')
export const skillSong_burst_mult_ = equal(
  condSkillSong,
  'on',
  subscript(input.total.burstIndex, dm.burst.songDmg_, { unit: '%' })
)

export const [condA1VortexPath, condA1Vortex] = cond(key, 'a1Vortex')
export const a1Vortex_anemo_enemyRes_ = greaterEq(
  input.asc,
  1,
  equal(condA1Vortex, 'on', dm.passive1.anemo_enemyRes_)
)

export const [condA4LeadVocalPath, condA4LeadVocal] = cond(key, 'a4LeadVocal')
// Rotation-managed eligibility is attached to the damage instance. Shared reactions
// use their owner's pool, so the same bonus must reach every contributor.
const [, condA4Hit] = cond(key, 'a4Hit')
const a4Hit_elemental = equal(
  condA4Hit,
  'elemental',
  greaterEq(
    input.asc,
    4,
    min(3500, max(0, prod(sum(input.total.hp, -40000), 0.14)))
  )
)
const a4Hit_stellar = equal(
  condA4Hit,
  'stellar',
  greaterEq(
    input.asc,
    4,
    min(6500, max(0, prod(sum(input.total.hp, -40000), 0.26)))
  )
)
// Technically incorrect, should only apply to specific moves
// But we don't have a way to support that atm
export const [a4LeadVocal_hydro_dmgIncDisp, a4LeadVocal_hydro_dmgInc] =
  activeCharBuff(
    target.charKey,
    greaterEq(
      input.asc,
      4,
      equal(
        condA4LeadVocal,
        'on',
        min(
          max(
            prod(
              sum(input.total.hp, -dm.passive2.hpThresh),
              1 / 1000,
              dm.passive2.hydrocryo_dmgInc
            ),
            0
          ),
          dm.passive2.maxHydrocryo_dmgInc
        )
      )
    ),
    { path: 'hydro_dmgInc' }
  )
export const [a4LeadVocal_cryo_dmgIncDisp, a4LeadVocal_cryo_dmgInc] =
  activeCharBuff(
    target.charKey,
    { ...a4LeadVocal_hydro_dmgIncDisp },
    { path: 'cryo_dmgInc' }
  )
export const [
  a4LeadVocal_stellarswirl_dmgIncDisp,
  a4LeadVocal_stellarswirl_dmgInc,
] = activeCharBuff(
  target.charKey,
  greaterEq(
    input.asc,
    4,
    equal(
      condA4LeadVocal,
      'on',
      min(
        max(
          prod(
            sum(input.total.hp, -dm.passive2.hpThresh),
            1 / 1000,
            dm.passive2.stellarswirl_dmgInc
          ),
          0
        ),
        dm.passive2.maxStellarswirl_dmgInc
      )
    )
  ),
  { path: 'stellarswirl_dmgInc' }
)

export const [condA4ChorusPath, condA4Chorus] = cond(key, 'a4Chorus')
export const [a4Chorus_hydro_dmgIncDisp, a4Chorus_hydro_dmgInc] =
  inactiveCharBuff(
    greaterEq(
      input.asc,
      4,
      equal(
        condA4Chorus,
        'on',
        min(
          max(
            prod(
              sum(input.total.hp, -dm.passive2.hpThresh),
              1 / 1000,
              dm.passive2.hydrocryo_dmgInc
            ),
            0
          ),
          dm.passive2.maxHydrocryo_dmgInc
        )
      )
    ),
    { path: 'hydro_dmgInc' }
  )
export const [a4Chorus_cryo_dmgIncDisp, a4Chorus_cryo_dmgInc] =
  inactiveCharBuff({ ...a4Chorus_hydro_dmgIncDisp }, { path: 'cryo_dmgInc' })
export const [a4Chorus_stellarswirl_dmgIncDisp, a4Chorus_stellarswirl_dmgInc] =
  inactiveCharBuff(
    greaterEq(
      input.asc,
      4,
      equal(
        condA4Chorus,
        'on',
        min(
          max(
            prod(
              sum(input.total.hp, -dm.passive2.hpThresh),
              1 / 1000,
              dm.passive2.stellarswirl_dmgInc
            ),
            0
          ),
          dm.passive2.maxStellarswirl_dmgInc
        )
      )
    ),
    { path: 'stellarswirl_dmgInc' }
  )

export const [condC1HealPath, condC1Heal] = cond(key, 'c1Heal')
export const c1Heal_atk = greaterEq(
  input.constellation,
  1,
  equal(condC1Heal, 'on', prod(input.total.hp, percent(dm.constellation1.atk_)))
)

export const [condC2StatePath, condC2State] = cond(key, 'c2State')
export const [c2State_hydro_critDMG_disp, c2State_hydro_critDMG_] =
  activeCharBuff(
    target.charKey,
    greaterEq(
      input.constellation,
      2,
      equal(condC2State, 'voice', dm.constellation2.hydrocryo_critDMG_)
    ),
    { path: 'hydro_critDMG_' },
    greaterEq(input.constellation, 6, 1)
  )
export const [c2State_cryo_critDMG_disp, c2State_cryo_critDMG_] =
  activeCharBuff(
    target.charKey,
    greaterEq(
      input.constellation,
      2,
      equal(condC2State, 'voice', dm.constellation2.hydrocryo_critDMG_)
    ),
    { path: 'cryo_critDMG_' },
    greaterEq(input.constellation, 6, 1)
  )
export const [
  c2State_stellarswirl_critDMG_disp,
  c2State_stellarswirl_critDMG_,
] = activeCharBuff(
  target.charKey,
  greaterEq(
    input.constellation,
    2,
    equal(condC2State, 'vortex', dm.constellation2.stellarswirl_critDMG_)
  ),
  { path: 'stellarswirl_critDMG_' },
  greaterEq(input.constellation, 6, 1)
)

export const [condC4StatePath, condC4State] = cond(key, 'c4State')
export const c4State_heal_ = infoMut(
  sum(
    one,
    greaterEq(
      input.constellation,
      4,
      equal(condC4State, 'below', dm.constellation4.heal_)
    )
  ),
  { unit: '%' }
)
export const c4State_hp_ = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4State,
    {
      above1: percent(dm.constellation4.hp_),
      above2: percent(dm.constellation4.hp_ * 2),
      above3: percent(dm.constellation4.hp_ * 3),
    },
    naught
  )
)

export const c6Song_stellarswirl_specialDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condSkillSong, 'on', dm.constellation6.stellarswirl_specialDmg_)
)
export const c6Song_hydro_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(condSkillSong, 'on', dm.constellation6.hydrocryo_dmg_)
)
export const c6Song_cryo_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(condSkillSong, 'on', dm.constellation6.hydrocryo_dmg_)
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
    skillDmg: dmgNode('hp', dm.skill.skillDmg, 'skill'),
    hornDmg: dmgNode('hp', dm.skill.hornDmg, 'skill'),
    songHeal: healNodeTalent(
      'hp',
      dm.skill.songHealMult,
      dm.skill.songHealFlat,
      'skill',
      undefined,
      c4State_heal_
    ),
  },
  burst: {
    // In Song the dump multiplies the damage by Vodyanitsa_ElementalBurst_DamageRatio (default 1,
    // the talent adds the Song bonus to it), so the bonus multiplies the HP coefficient
    skillDmg: customDmgNode(
      prod(
        input.total.hp,
        subscript(input.total.burstIndex, dm.burst.skillDmg),
        sum(one, skillSong_burst_mult_)
      ),
      'burst'
    ),
  },
  passive2: {
    a4LeadVocal_hydro_dmgIncDisp,
    a4LeadVocal_cryo_dmgIncDisp,
    a4LeadVocal_stellarswirl_dmgIncDisp,
    a4Chorus_hydro_dmgIncDisp,
    a4Chorus_cryo_dmgIncDisp,
    a4Chorus_stellarswirl_dmgIncDisp,
  },
  constellation1: {
    c1Heal_atk,
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    hp_: c4State_hp_,
  },
  teamBuff: {
    premod: {
      hydro_enemyRes_: skillHit_hydro_enemyRes_,
      cryo_enemyRes_: skillHit_cryo_enemyRes_,
      anemo_enemyRes_: a1Vortex_anemo_enemyRes_,
      hydro_dmgInc: sum(
        a4LeadVocal_hydro_dmgInc,
        a4Chorus_hydro_dmgInc,
        a4Hit_elemental
      ),
      cryo_dmgInc: sum(
        a4LeadVocal_cryo_dmgInc,
        a4Chorus_cryo_dmgInc,
        a4Hit_elemental
      ),
      stellarswirl_dmgInc: sum(
        a4LeadVocal_stellarswirl_dmgInc,
        a4Chorus_stellarswirl_dmgInc,
        a4Hit_stellar
      ),
      hydro_critDMG_: c2State_hydro_critDMG_,
      cryo_critDMG_: c2State_cryo_critDMG_,
      stellarswirl_critDMG_: c2State_stellarswirl_critDMG_,
      stellarswirl_specialDmg_: c6Song_stellarswirl_specialDMG_,
      hydro_dmg_: c6Song_hydro_dmg_,
      cryo_dmg_: c6Song_cryo_dmg_,
    },
    total: {
      atk: c1Heal_atk,
    },
  },
})
