import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allElementWithPhyKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import {
  compareEq,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Zhongli' satisfies CharacterKey
export const en = enlightened(key, 'both')
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    stele: skillParam_gen.skill[s++],
    resonance: skillParam_gen.skill[s++],
    pressCD: skillParam_gen.skill[s++][0],
    holdDMG: skillParam_gen.skill[s++],
    shield: skillParam_gen.skill[s++],
    shield_: skillParam_gen.skill[s++],
    shileDuration: skillParam_gen.skill[s++][0],
    holdCD: skillParam_gen.skill[s++][0],
    enemyRes_: -0.2,
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    shield_: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    auto_: skillParam_gen.passive2[p2++][0],
    skill_: skillParam_gen.passive2[p2++][0],
    burst_: skillParam_gen.passive2[p2++][0],
  },
  // Enlightenment: Empyrean (no params in the game data: the numbers of its text)
  lockedPassive: {
    empyreanDmg: 0.259,
    empyreanCd: 1.8,
    enemyRes_PerKHp: 0.005,
    maxEnemyRes_: 0.175,
    enemyResDuration: 6,
    grandAccordHp_: 0.25,
  },
  constellation1: {
    twoStelesMult: skillParam_gen.constellation1[0],
  },
  constellation2: {
    all_dmg_: skillParam_gen.constellation2[0],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[1],
    burst_dmg_: skillParam_gen.constellation4[2],
    hp_: skillParam_gen.constellation4[3],
    hpDuration: skillParam_gen.constellation4[4],
  },
  constellation6: {
    hp_: skillParam_gen.constellation6[1],
    spearCd: skillParam_gen.constellation6[2],
    spearDmg: skillParam_gen.constellation6[3],
    critDMG_: skillParam_gen.constellation6[4],
  },
} as const
export const [condSkillPath, condSkill] = cond(key, 'skill')
export const nodesSkill = objKeyValMap(allElementWithPhyKeys, (k) => [
  `${k}_enemyRes_`,
  equal('on', condSkill, percent(dm.skill.enemyRes_)),
])

/** Accord, by the number of other Liyue characters: Planet Befall's DMG + this much of his Max HP */
const burstHp_ = [0, 0.49, 0.59, 0.69]
export const accord_burst_dmgInc = equal(
  en.accord,
  1,
  prod(
    subscript(sum(tally.liyue, -1), burstHp_, { unit: '%' }),
    input.total.hp
  )
)

// Accord: Empyrean Resonance's hits lower every RES by 0.5% per 1,000 of his Max HP (17.5% at most)
export const [condEmpyreanHitPath, condEmpyreanHit] = cond(key, 'empyreanHit')
export const nodesEmpyrean = objKeyValMap(allElementWithPhyKeys, (k) => [
  `${k}_enemyRes_`,
  equal(
    en.accord,
    1,
    equal(
      'on',
      condEmpyreanHit,
      prod(
        percent(-1),
        min(
          prod(
            input.total.hp,
            percent(dm.lockedPassive.enemyRes_PerKHp / 1000)
          ),
          percent(dm.lockedPassive.maxEnemyRes_)
        )
      )
    )
  ),
])

/** Grand Accord: Max HP +25% for him and the other Enlightened members */
export const grandAccord_hp_disp = equal(
  en.isEnlightened,
  1,
  equal(en.grandAccord, 1, percent(dm.lockedPassive.grandAccordHp_)),
  { path: 'hp_', isTeamBuff: true }
)

// Enlightened C1, Accord: Empyrean Resonance deals 139% while 2 Stone Steles reach the character
export const [condC1TwoStelesPath, condC1TwoSteles] = cond(key, 'c1TwoSteles')
const empyreanMult = compareEq(
  greaterEq(input.constellation, 1, equal('on', condC1TwoSteles, 1)),
  1,
  dm.constellation1.twoStelesMult,
  1
)

// Accord: the active character near a Stone Stele has Lithic Unity. Enlightened C2: while it lasts,
// that character and Zhongli (off the field too) deal 50% more DMG; C6: and have 80% more CRIT DMG
export const [condLithicUnityPath, condLithicUnity] = cond(key, 'lithicUnity')
const lithicUnity = (constellation: number, bonus: number) =>
  greaterEq(
    input.constellation,
    constellation,
    equal(en.accord, 1, equal('on', condLithicUnity, percent(bonus)))
  )
export const c2_all_dmg_disp = infoMut(
  lithicUnity(2, dm.constellation2.all_dmg_),
  { path: 'all_dmg_', isTeamBuff: true }
)
export const c6_critDMG_disp = infoMut(
  lithicUnity(6, dm.constellation6.critDMG_),
  { path: 'critDMG_', isTeamBuff: true }
)
const zhongliOrActive = (n: NumNode) =>
  greaterEq(
    sum(
      equal(target.charKey, key, 1),
      equal(target.charKey, input.activeCharKey, 1)
    ),
    1,
    n
  )

// Enlightened C4: Planet Befall's DMG +200%; his Max HP +50% for 15 s after it
export const c4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(en.isEnlightened, 1, percent(dm.constellation4.burst_dmg_))
)
export const [condC4AfterBurstPath, condC4AfterBurst] = cond(
  key,
  'c4AfterBurst'
)
export const c4_hp_ = greaterEq(
  input.constellation,
  4,
  equal(
    en.isEnlightened,
    1,
    equal('on', condC4AfterBurst, percent(dm.constellation4.hp_))
  )
)

export const [condP1Path, condP1] = cond(key, 'p1')
export const nodeP1 = greaterEq(
  input.asc,
  1,
  lookup(
    condP1,
    objKeyMap(range(1, 5), (i) => percent(dm.passive1.shield_ * i)),
    naught
  )
)

const p4AutoDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.auto_), input.premod.hp)
)
export const p4normalDmgInc = { ...p4AutoDmgInc }
export const p4ChargedDmgInc = { ...p4AutoDmgInc }
export const p4PlungingDmgInc = { ...p4AutoDmgInc }
export const p4SKillDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.skill_), input.premod.hp)
)
export const p4BurstDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.burst_), input.premod.hp)
)

const nodeC6 = greaterEq(
  input.constellation,
  6,
  customHealNode(prod(percent(dm.constellation6.hp_), input.total.hp))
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
    stele: dmgNode('atk', dm.skill.stele, 'skill'),
    resonance: dmgNode('atk', dm.skill.resonance, 'skill'),
    holdDMG: dmgNode('atk', dm.skill.holdDMG, 'skill'),
    shield: shieldElement(
      'geo',
      shieldNodeTalent('hp', dm.skill.shield_, dm.skill.shield, 'skill')
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive2: {
    p4normalDmgInc,
    p4ChargedDmgInc,
    p4PlungingDmgInc,
    p4SKillDmgInc,
    p4BurstDmgInc,
  },
  lockedPassive: {
    // (a Stone Stele's special resonance: read as Elemental Skill DMG, as the steles' own)
    empyreanDmg: equal(
      en.accord,
      1,
      customDmgNode(
        prod(
          percent(dm.lockedPassive.empyreanDmg),
          input.total.hp,
          infoMut(empyreanMult, { unit: '%' })
        ),
        'skill',
        hitEle.geo
      )
    ),
  },
  constellation6: {
    heal: nodeC6,
    // Enlightened C6, Accord: Splendorous Heavens' stone spear (no talent tag in its text)
    spearDmg: greaterEq(
      input.constellation,
      6,
      equal(
        en.accord,
        1,
        customDmgNode(
          prod(percent(dm.constellation6.spearDmg), input.total.hp),
          'elemental',
          hitEle.geo
        )
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      skillBoost: nodeC3,
      burstBoost: nodeC5,
      normal_dmgInc: p4normalDmgInc,
      charged_dmgInc: p4ChargedDmgInc,
      plunging_dmgInc: p4PlungingDmgInc,
      skill_dmgInc: p4SKillDmgInc,
      burst_dmgInc: p4BurstDmgInc,
      burst_dmg_: c4_burst_dmg_,
      hp_: c4_hp_,
    },
    teamBuff: {
      premod: {
        shield_: nodeP1,
        all_dmg_: zhongliOrActive(c2_all_dmg_disp),
        critDMG_: zhongliOrActive(c6_critDMG_disp),
        hp_: targetEnlightened(grandAccord_hp_disp),
        ...nodesSkill,
      },
    },
    flags: en.flags,
  },
  {
    premod: { burst_dmgInc: accord_burst_dmgInc },
    teamBuff: { premod: nodesEmpyrean },
  }
)
