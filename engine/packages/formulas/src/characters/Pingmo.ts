import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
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
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Pingmo' satisfies CharacterKey
const elementKey = 'hydro'
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3 (x3)
      skillParam_gen.auto[++a], // 4
      skillParam_gen.auto[++a], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stamina: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    // Cleansing: DMG added per stack consumed, as a share of Pingmo's ATK
    onField_dmgInc: skillParam_gen.skill[s++],
    offField_dmgInc: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    enigmaInterval: skillParam_gen.skill[s++][0],
    atkCap: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    lotusDmg: skillParam_gen.burst[b++],
    pavilionDmg: skillParam_gen.burst[b++],
    zitherDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    zitherInterval: skillParam_gen.burst[b++][0],
  },
  passive2: {
    ele_dmg_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
    maxEle_dmg_: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    atkCap: skillParam_gen.constellation1[0],
    atk_: skillParam_gen.constellation1[1],
    panoramaAtk_: skillParam_gen.constellation1[2],
  },
  constellation2: {
    cleansingMult: skillParam_gen.constellation2[0],
  },
  constellation4: {
    enemyDefRed_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    critDMG_: skillParam_gen.constellation6[0],
    critDuration: skillParam_gen.constellation6[1],
    normal_dmgInc: skillParam_gen.constellation6[2],
    duration: skillParam_gen.constellation6[3],
  },
} as const

// Numbers only in the texts (glossary, A1, C1, C6, Enlightenment: no params)
export const cleansingMaxStacks = 5
export const cleansingDuration = 20
export const lotusCd = 3
export const pavilionCd = 4
export const a1IntervalRed = 0.4
export const a1MaxStacks = 2
export const c1MaxStacks = 3
export const c1Duration = 6
export const c6NormalHits = 7
export const grandAccordAtk_ = 0.3

export const en = enlightened(key, 'both')

export const [condCleansingPath, condCleansing] = cond(key, 'cleansing')
export const [condA4Path, condA4] = cond(key, 'a4Panorama')
export const [condC1Path, condC1] = cond(key, 'c1Atk')
export const [condC4Path, condC4] = cond(key, 'c4Manifest')
export const [condC6CritPath, condC6Crit] = cond(key, 'c6Cleansing')
export const [condC6BurstPath, condC6Burst] = cond(key, 'c6Burst')

/** A1: other Liyue members (max 2), each 0.4 s off the Enigma intervals and trigger CDs */
export const a1Stacks = greaterEq(
  input.asc,
  1,
  min(sum(tally.liyue, -1), a1MaxStacks)
)
const a1Red = prod(a1Stacks, a1IntervalRed)
export const enigmaInterval = sum(dm.skill.enigmaInterval, prod(-1, a1Red))
export const lotusTriggerCd = sum(lotusCd, prod(-1, a1Red))
export const pavilionTriggerCd = sum(pavilionCd, prod(-1, a1Red))
export const zitherInterval = sum(dm.burst.zitherInterval, prod(-1, a1Red))

/** Whom her Enlightenment's effects reach: the Enlightened members (C2: every member) */
const enlightenmentReceiver = (n: NumNode) =>
  greaterEq(
    sum(greaterEq(input.constellation, 2, 1), targetEnlightened(constant(1))),
    1,
    n
  )
/** Cleansing reaches Pingmo, and with Accord the other members too */
const cleansingReceiver = (n: NumNode) =>
  greaterEq(
    sum(
      equal(target.charKey, key, 1),
      equal(en.accord, 1, enlightenmentReceiver(constant(1)))
    ),
    1,
    n
  )

export const cleansingAtk = min(
  input.total.atk,
  sum(
    dm.skill.atkCap,
    greaterEq(
      input.constellation,
      1,
      dm.constellation1.atkCap - dm.skill.atkCap
    )
  )
)
const c2Mult = sum(
  1,
  greaterEq(input.constellation, 2, dm.constellation2.cleansingMult - 1)
)
const cleansingInc = (multi: number[]) =>
  equal(
    condCleansing,
    'on',
    prod(
      subscript(input.total.skillIndex, multi, { unit: '%' }),
      cleansingAtk,
      c2Mult
    )
  )
const onFieldInc = cleansingInc(dm.skill.onField_dmgInc)
const offFieldInc = cleansingInc(dm.skill.offField_dmgInc)
export const cleansing_normal_dmgIncDisp = infoMut(
  { ...onFieldInc },
  { path: 'normal_dmgInc', isTeamBuff: true }
)
export const cleansing_charged_dmgIncDisp = infoMut(
  { ...onFieldInc },
  { path: 'charged_dmgInc', isTeamBuff: true }
)
export const cleansing_plunging_dmgIncDisp = infoMut(
  { ...onFieldInc },
  { path: 'plunging_dmgInc', isTeamBuff: true }
)
export const cleansing_skill_dmgIncDisp = infoMut(
  { ...offFieldInc },
  { path: 'skill_dmgInc', isTeamBuff: true }
)
export const cleansing_burst_dmgIncDisp = infoMut(
  { ...offFieldInc },
  { path: 'burst_dmgInc', isTeamBuff: true }
)
const onField = (n: NumNode) =>
  cleansingReceiver(equal(input.activeCharKey, target.charKey, n))
const offField = (n: NumNode) =>
  cleansingReceiver(unequal(input.activeCharKey, target.charKey, n))

const a4Ele_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4,
    'on',
    min(
      prod(input.total.atk, 1 / 100, percent(dm.passive2.ele_dmg_)),
      percent(dm.passive2.maxEle_dmg_)
    )
  )
)
export const a4Ele_dmg_Disp = objKeyValMap(allElementKeys, (ele) => [
  `${ele}_dmg_`,
  infoMut({ ...a4Ele_dmg_ }, { path: `${ele}_dmg_`, isTeamBuff: true }),
])

export const c1StacksArr = range(1, c1MaxStacks)
export const c1Atk_ = greaterEq(
  input.constellation,
  1,
  lookup(
    condC1,
    objKeyMap(c1StacksArr, (i) => percent(i * dm.constellation1.atk_)),
    naught
  ),
  { path: 'atk_' }
)
export const c1PanoramaAtk_ = greaterEq(
  input.constellation,
  1,
  greaterEq(
    input.asc,
    4,
    equal(condA4, 'on', percent(dm.constellation1.panoramaAtk_))
  ),
  { path: 'atk_' }
)

export const grandAccordAtk_Disp = infoMut(
  equal(
    en.isEnlightened,
    1,
    equal(en.grandAccord, 1, percent(grandAccordAtk_))
  ),
  { path: 'atk_', isTeamBuff: true }
)

export const c4_enemyDefRed_ = greaterEq(
  input.constellation,
  4,
  equal(condC4, 'on', percent(dm.constellation4.enemyDefRed_)),
  { path: 'enemyDefRed_', isTeamBuff: true }
)

export const c6_critDMG_Disp = greaterEq(
  input.constellation,
  6,
  equal(condC6Crit, 'on', percent(dm.constellation6.critDMG_)),
  { path: 'critDMG_', isTeamBuff: true }
)
export const c6_normal_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condC6Burst,
    'on',
    prod(percent(dm.constellation6.normal_dmgInc), input.total.atk)
  ),
  { path: 'normal_dmgInc' }
)
const c6Infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr(condC6Burst, 'on', elementKey)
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
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    lotusDmg: dmgNode('atk', dm.burst.lotusDmg, 'burst'),
    pavilionDmg: dmgNode('atk', dm.burst.pavilionDmg, 'burst'),
    zitherDmg: dmgNode('atk', dm.burst.zitherDmg, 'burst'),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    atk_: sum(c1Atk_, c1PanoramaAtk_),
    normal_dmgInc: c6_normal_dmgInc,
  },
  infusion: {
    overridableSelf: c6Infusion,
  },
  teamBuff: {
    premod: {
      normal_dmgInc: onField(cleansing_normal_dmgIncDisp),
      charged_dmgInc: onField(cleansing_charged_dmgIncDisp),
      plunging_dmgInc: onField(cleansing_plunging_dmgIncDisp),
      skill_dmgInc: offField(cleansing_skill_dmgIncDisp),
      burst_dmgInc: offField(cleansing_burst_dmgIncDisp),
      ...a4Ele_dmg_Disp,
      atk_: enlightenmentReceiver(grandAccordAtk_Disp),
      enemyDefRed_: c4_enemyDefRed_,
      critDMG_: cleansingReceiver(c6_critDMG_Disp),
    },
  },
  flags: en.flags,
})
