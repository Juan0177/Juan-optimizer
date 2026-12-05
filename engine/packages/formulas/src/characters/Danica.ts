import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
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
  type NumNode,
  naught,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Danica' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 3 (x2)
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    spinningDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    entryDmg: skillParam_gen.skill[s++], // Entry Skill E2, Stellar-Conduct (ATK)
    onFieldDmg: skillParam_gen.skill[s++], // On-Field Skill E2, Stellar-Conduct (ATK)
    coordDmg: skillParam_gen.skill[s++],
    shieldAtk_: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    anchorHitArr: [
      skillParam_gen.skill[s++], // 1
      skillParam_gen.skill[s++], // 2
      skillParam_gen.skill[s++], // 3 (x2)
      skillParam_gen.skill[s++], // 4
    ],
    anchorDuration: skillParam_gen.skill[s++][0],
    entryCd: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    hit1Dmg: skillParam_gen.burst[b++],
    hit1ScDmg: skillParam_gen.burst[b++],
    hit234Dmg: skillParam_gen.burst[b++],
    hit5Dmg: skillParam_gen.burst[b++],
    hit5ScDmg: skillParam_gen.burst[b++],
    atkRatio: skillParam_gen.burst[b++],
    maxAtk: skillParam_gen.burst[b++],
    onFieldDmg_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    electro_enemyRes_: skillParam_gen.passive1[0][0],
    radElectro_enemyRes_: skillParam_gen.passive1[1][0],
    radCryo_enemyRes_: skillParam_gen.passive1[2][0],
  },
  passive2: {
    atk_: skillParam_gen.passive2[0][0],
    atkSPD_: 0.2, // A4 ATK SPD is only in the description text (20%)
  },
  passive3: {
    baseDmgPer100Atk: skillParam_gen.passive3![0][0],
    maxBaseDmg: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    energy: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
    defenseInc: skillParam_gen.constellation1[2],
    battleInc: skillParam_gen.constellation1[3],
  },
  constellation2: {
    decreeMult: skillParam_gen.constellation2[0], // Cleansing Edict Will to Purge: 150% DMG
    stacks: skillParam_gen.constellation2[1],
    allyAtkMult: skillParam_gen.constellation2[2],
    selfMaxStacks: skillParam_gen.constellation2[3],
    selfAtkMult: skillParam_gen.constellation2[4],
  },
  constellation6: {
    stellarconduct_specialDmg_: skillParam_gen.constellation6[0],
    defenseAtkStep: skillParam_gen.constellation6[1],
    defenseDmg_: skillParam_gen.constellation6[2],
    defenseMaxDmg_: skillParam_gen.constellation6[3],
    battleAtkStep: skillParam_gen.constellation6[4],
    battleCritRate_: skillParam_gen.constellation6[5],
    battleCritDMG_: skillParam_gen.constellation6[6],
    battleMaxCritRate_: skillParam_gen.constellation6[7],
    battleMaxCritDMG_: skillParam_gen.constellation6[8],
  },
} as const

export const [condAnchorPath, condAnchor] = cond(key, 'anchor')
export const anchorOn = equal(condAnchor, 'on', 1)
export const [condMaidPath, condMaid] = cond(key, 'maidForm') // defense | battle
export const [condBurstEnhPath, condBurstEnh] = cond(key, 'burstEnhanced')
export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
export const a4StacksArr = range(1, 3)
const a4Stacks = lookup(
  condA4Stacks,
  objKeyMap(a4StacksArr, (n) => constant(n)),
  naught
)
export const [condRadiancePath, condRadiance] = cond(key, 'a0StellarRadianceSc')
const radianceOn = equal(condRadiance, 'on', 1)
export const [condC2ToastPath, condC2Toast] = cond(key, 'c2Toast')
export const [condC2SelfToastPath, condC2SelfToast] = cond(key, 'c2SelfToast')
export const c2SelfToastArr = range(1, dm.constellation2.selfMaxStacks)

export const inDefense = equal(condMaid, 'defense', 1)
export const inBattle = equal(condMaid, 'battle', 1)
const burstEnhanced = equal(condBurstEnh, 'on', 1)

export const a1_electro_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      anchorOn,
      1,
      sum(
        percent(-dm.passive1.electro_enemyRes_),
        equal(radianceOn, 1, percent(-dm.passive1.radElectro_enemyRes_))
      )
    )
  ),
  { path: 'electro_enemyRes_' }
)
export const a1_cryo_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      anchorOn,
      1,
      equal(radianceOn, 1, percent(-dm.passive1.radCryo_enemyRes_))
    )
  ),
  { path: 'cryo_enemyRes_' }
)

// A4: Defense Maid -> ATK per Entry Skill E2; Battle Maid -> ATK SPD per On-Field Skill E2
export const a4_atk_ = infoMut(
  greaterEq(
    input.asc,
    4,
    // One-time +20% ATK in Defense Maid (community datamine: does not stack)
    equal(inDefense, 1, percent(dm.passive2.atk_))
  ),
  { path: 'atk_' }
)
export const a4_atkSPD_ = greaterEq(
  input.asc,
  4,
  equal(inBattle, 1, prod(a4Stacks, percent(dm.passive2.atkSPD_)))
)

// A0 (Stellar passive): Base Stellar-Conduct DMG from Danica's ATK
export const a0_stellarconduct_baseDmg_ = infoMut(
  min(
    prod(percent(dm.passive3.baseDmgPer100Atk), input.total.atk, 1 / 100),
    percent(dm.passive3.maxBaseDmg)
  ),
  { path: 'stellarconduct_baseDmg_', isTeamBuff: true }
)

// Burst enhancement (cast in Radiance: Stellar-Conduct while in a Maid Form)
const c1DefenseMult = sum(
  percent(1),
  greaterEq(input.constellation, 1, percent(dm.constellation1.defenseInc))
)
const c1BattleMult = sum(
  percent(1),
  greaterEq(input.constellation, 1, percent(dm.constellation1.battleInc))
)
// Defense Maid: party ATK = ratio x Danica's ATK (pre-team-buff), capped. Applied at `total`
// to avoid a feedback loop with Danica's own ATK.
export const burstDefense_atkDisp = infoMut(
  equal(
    inDefense,
    1,
    equal(
      burstEnhanced,
      1,
      prod(
        c1DefenseMult,
        min(
          prod(
            subscript(input.total.burstIndex, dm.burst.atkRatio, { unit: '%' }),
            input.premod.atk
          ),
          subscript(input.total.burstIndex, dm.burst.maxAtk)
        )
      )
    )
  ),
  { path: 'atk', isTeamBuff: true }
)
// Battle Maid: Will to Purge's own multiplier grows (dump Avatar_Danica_E2_Field_Attack:
// E2_Field_StarSC_Dmg × ATK × (1 + FormalDress_Combat_E2DmgUp × FormalDress_EffectMultiplier_Combat)),
// not a DMG Bonus added to the EM bonus
export const burstBattle_onField_dmg_ = infoMut(
  equal(
    inBattle,
    1,
    equal(
      burstEnhanced,
      1,
      prod(
        c1BattleMult,
        subscript(input.total.burstIndex, dm.burst.onFieldDmg_, {
          unit: '%',
        })
      )
    )
  ),
  { name: ct.chg('burst.skillParams.5'), unit: '%' }
)
const onFieldMult = sum(percent(1), burstBattle_onField_dmg_)

// C2 "Toast" (10 stacks per member when the Anchor is summoned): party Stellar-Conduct DMG
// +80% of Danica's ATK per stack consumed
export const c2Toast_dmgIncDisp = greaterEq(
  input.constellation,
  2,
  equal(
    condC2Toast,
    'on',
    prod(percent(dm.constellation2.allyAtkMult), input.total.atk)
  ),
  { path: 'stellarconduct_dmgInc', isTeamBuff: true }
)
// C2: Battle Maid, Danica consumes up to 2 of her stacks on her Stellar-Conduct hit for one +500%
// ATK addition (the dump's DamageExtra adds ATK × ratio once per hit, whatever count it consumes)
export const c2SelfToast_dmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    inBattle,
    1,
    lookup(
      condC2SelfToast,
      objKeyMap(c2SelfToastArr, () =>
        prod(percent(dm.constellation2.selfAtkMult), input.total.atk)
      ),
      naught
    )
  ),
  { path: 'stellarconduct_dmgInc' }
)
const c2SelfToastOn = equal(
  inBattle,
  1,
  lookup(
    condC2SelfToast,
    objKeyMap(c2SelfToastArr, () => constant(1)),
    naught
  )
)
const c2Toast_dmgInc = compareEq(
  target.charKey,
  key,
  equal(c2SelfToastOn, 0, c2Toast_dmgIncDisp),
  c2Toast_dmgIncDisp
)

// C6: Anchor -> party Stellar-Conduct DMG Elevated (擢升) 15%
export const c6_stellarconduct_specialDmg_ = greaterEq(
  input.constellation,
  6,
  equal(anchorOn, 1, percent(dm.constellation6.stellarconduct_specialDmg_)),
  { path: 'stellarconduct_specialDmg_', isTeamBuff: true }
)
// C6: Defense Maid -> active character Stellar-Conduct DMG +10% per 1000 ATK (max 40%)
export const c6Defense_dmg_Disp = greaterEq(
  input.constellation,
  6,
  equal(
    inDefense,
    1,
    min(
      prod(
        percent(dm.constellation6.defenseDmg_),
        input.total.atk,
        1 / dm.constellation6.defenseAtkStep
      ),
      percent(dm.constellation6.defenseMaxDmg_)
    )
  ),
  { path: 'stellarconduct_dmg_', isTeamBuff: true }
)
const c6Defense_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6Defense_dmg_Disp
)
// C6: Battle Maid -> On-Field Skill E2 CRIT Rate / CRIT DMG per 500 ATK
export const c6Battle_critRate_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      inBattle,
      1,
      min(
        prod(
          percent(dm.constellation6.battleCritRate_),
          input.total.atk,
          1 / dm.constellation6.battleAtkStep
        ),
        percent(dm.constellation6.battleMaxCritRate_)
      )
    ),
    { path: 'critRate_' }
  ),
  { path: 'critRate_' }
)
export const c6Battle_critDMG_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      inBattle,
      1,
      min(
        prod(
          percent(dm.constellation6.battleCritDMG_),
          input.total.atk,
          1 / dm.constellation6.battleAtkStep
        ),
        percent(dm.constellation6.battleMaxCritDMG_)
      )
    ),
    { path: 'critDMG_' }
  ),
  { path: 'critDMG_' }
)

const scTalent = (
  lvlMultiplier: number[],
  talentType: 'skill' | 'burst',
  additional = {},
  specialMultiplier?: NumNode
) =>
  stellarDmgNode(
    subscript(input.total[`${talentType}Index`], lvlMultiplier, { unit: '%' }),
    'atk',
    'stellarconduct',
    'electro',
    additional,
    specialMultiplier
  )

const onFieldAddl = {
  premod: {
    stellarconduct_dmgInc: c2SelfToast_dmgInc,
    critRate_: c6Battle_critRate_,
    critDMG_: c6Battle_critDMG_,
  },
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spinningDmg: dmgNode('atk', dm.charged.spinningDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    coordDmg: dmgNode('atk', dm.skill.coordDmg, 'skill'),
    ...Object.fromEntries(
      dm.skill.anchorHitArr.map((arr, i) => [
        `anchor${i}`,
        dmgNode('atk', arr, 'normal', hitEle.electro, undefined, 'skill'),
      ])
    ),
    entryDmg: scTalent(dm.skill.entryDmg, 'skill'),
    onFieldDmg: scTalent(
      dm.skill.onFieldDmg,
      'skill',
      onFieldAddl,
      onFieldMult
    ),
    // C2: the Will to Purge cast with Cleansing Edict (hold Normal Attack within 6s of the
    // combat-entry Will to Protect; not again while the Storm Anchor lasts) deals 150% of its
    // original DMG
    decreeDmg: greaterEq(
      input.constellation,
      2,
      scTalent(
        dm.skill.onFieldDmg,
        'skill',
        onFieldAddl,
        prod(constant(dm.constellation2.decreeMult), onFieldMult)
      )
    ),
    shield: shieldNodeTalent(
      'atk',
      dm.skill.shieldAtk_,
      dm.skill.shieldFlat,
      'skill'
    ),
    electroShield: shieldElement(
      'electro',
      shieldNodeTalent('atk', dm.skill.shieldAtk_, dm.skill.shieldFlat, 'skill')
    ),
  },
  burst: {
    defenseAtk: burstDefense_atkDisp,
    hit1Dmg: dmgNode('atk', dm.burst.hit1Dmg, 'burst'),
    hit1ScDmg: equal(
      radianceOn,
      1,
      scTalent(dm.burst.hit1ScDmg, 'burst', {
        premod: { stellarconduct_dmgInc: c2SelfToast_dmgInc },
      })
    ),
    hit234Dmg: dmgNode('atk', dm.burst.hit234Dmg, 'burst'),
    hit5Dmg: dmgNode('atk', dm.burst.hit5Dmg, 'burst'),
    hit5ScDmg: equal(
      radianceOn,
      1,
      scTalent(dm.burst.hit5ScDmg, 'burst', {
        premod: { stellarconduct_dmgInc: c2SelfToast_dmgInc },
      })
    ),
  },
  passive3: {
    a0_stellarconduct_baseDmg_,
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    atk_: a4_atk_,
    atkSPD_: a4_atkSPD_,
  },
  teamBuff: {
    premod: {
      electro_enemyRes_: a1_electro_enemyRes_,
      cryo_enemyRes_: a1_cryo_enemyRes_,
      stellarconduct_baseDmg_: a0_stellarconduct_baseDmg_,
      stellarconduct_dmgInc: c2Toast_dmgInc,
      stellarconduct_specialDmg_: c6_stellarconduct_specialDmg_,
      stellarconduct_dmg_: c6Defense_dmg_,
    },
    total: {
      atk: burstDefense_atkDisp,
    },
  },
  flags: {
    radiance: equalStr(condRadiance, 'on', 'sc'),
  },
})
