import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNode,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Beidou' satisfies CharacterKey
const elementKey = 'electro' satisfies ElementKey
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
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
    ],
  },
  charged: {
    spinningDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    shieldHp_: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    dmgBase: skillParam_gen.skill[s++],
    onHitDmgBonus: skillParam_gen.skill[s++], //DMG bonus on hit taken
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    burstDmg: skillParam_gen.burst[b++],
    lightningDmg: skillParam_gen.burst[b++],
    damageReduction: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  //pasive 1: 2, //additional targets for lightning arc
  ascension4: {
    normalDmg_: skillParam_gen.passive2[0][0], //Same value for all 3
    chargeDmg_: skillParam_gen.passive2[0][0],
    attackSpeed: skillParam_gen.passive2[0][0],
  },
  lockedPassive: {
    cdReduce: skillParam_gen.lockedPassive![0][0],
    energyRegen: skillParam_gen.lockedPassive![1][0],
    cd: skillParam_gen.lockedPassive![2][0],
  },
  constellation1: {
    shieldHp_: skillParam_gen.constellation1[0],
  },
  constellation4: {
    skillDmg: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    electroResShred_: -1 * skillParam_gen.constellation6[0],
    cryoResShred_: -1 * skillParam_gen.constellation6[1],
    eleMas: skillParam_gen.constellation6[2],
  },
} as const

export const [condLockStellarRadianceScPath, condLockStellarRadianceSc] = cond(
  key,
  'lockStellarRadianceSc'
)

//Toggleable stuff:
// A4: Unleashing <b>Tidecaller</b> with its maximum DMG Bonus
// Burst: During the duration of <b>Stormbreaker</b>

export const [condBurstPath, condBurst] = cond(key, 'burst')
export const [condA4Path, condA4] = cond(key, 'Ascension4')

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

const skillDmgOneHit = dm.skill.dmgBase.map(
  (dmg, i) => dmg + dm.skill.onHitDmgBonus[i]
)
const skillDmgTwoHits = dm.skill.dmgBase.map(
  (dmg, i) => dmg + 2 * dm.skill.onHitDmgBonus[i]
)

export const nodeBurstDmgRed_ = equal(
  condBurst,
  'on',
  subscript(input.total.burstIndex, dm.burst.damageReduction)
)
export const nodeBurstElectroResRed_ = greaterEq(
  input.constellation,
  6,
  equal(condBurst, 'on', percent(dm.constellation6.electroResShred_))
)
export const nodeBurstCryoResRed_ = greaterEq(
  input.constellation,
  6,
  equal(
    condLockRevelation,
    'on',
    equal(
      condLockStellarRadianceSc,
      'on',
      equal(condBurst, 'on', dm.constellation6.cryoResShred_)
    )
  )
)
export const nodeBurstEleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadianceSc,
        'on',
        equal(condBurst, 'on', dm.constellation6.eleMas)
      )
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const nodeBurstEleMas = equal(
  target.charKey,
  input.activeCharKey,
  nodeBurstEleMasDisp
)
export const nodeSkillNormalDmg_ = greaterEq(
  input.asc,
  4,
  equal(condA4, 'on', percent(dm.ascension4.normalDmg_))
)
export const nodeSkillChargeDmg_ = greaterEq(
  input.asc,
  4,
  equal(condA4, 'on', percent(dm.ascension4.chargeDmg_))
)
export const nodeSkillAttackSpeed_ = greaterEq(
  input.asc,
  4,
  equal(condA4, 'on', percent(dm.ascension4.attackSpeed))
)

const skillShieldNode = shieldNodeTalent(
  'hp',
  dm.skill.shieldHp_,
  dm.skill.shieldFlat,
  'skill'
)
const c1ShieldNode = shieldNode('hp', percent(dm.constellation1.shieldHp_), 0)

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
    shield: skillShieldNode,
    electroShield: shieldElement('electro', skillShieldNode),
    baseDmg: dmgNode('atk', dm.skill.dmgBase, 'skill'),
    dmgOneHit: dmgNode('atk', skillDmgOneHit, 'skill'),
    dmgTwoHits: dmgNode('atk', skillDmgTwoHits, 'skill'),
  },
  burst: {
    burstDmg: dmgNode('atk', dm.burst.burstDmg, 'burst'),
    lightningDmg: dmgNode('atk', dm.burst.lightningDmg, 'burst'),
  },
  constellation1: {
    shield: greaterEq(input.constellation, 1, c1ShieldNode),
    electroShield: greaterEq(
      input.constellation,
      1,
      shieldElement('electro', c1ShieldNode)
    ),
  },
  constellation4: {
    skillDmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation4.skillDmg)),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
}

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    normal_dmg_: nodeSkillNormalDmg_,
    charged_dmg_: nodeSkillChargeDmg_,
    atkSPD_: nodeSkillAttackSpeed_,
  },
  teamBuff: {
    premod: {
      electro_enemyRes_: nodeBurstElectroResRed_,
      dmgRed_: infoMut(nodeBurstDmgRed_, { path: 'dmgRed_' }),
      cryo_enemyRes_: nodeBurstCryoResRed_,
      eleMas: nodeBurstEleMas,
    },
  },
  flags: { radiance: equalStr(condLockStellarRadianceSc, 'on', 'sc') },
})
