import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  one,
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

export const key = 'Mona' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

let a = 0,
  s = 0,
  b = 0,
  sp = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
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
    dot: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    bubbleDuration: skillParam_gen.burst[b++][0],
    dmg: skillParam_gen.burst[b++],
    dmgBonusNeg: skillParam_gen.burst[b++],
    omenDuration: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    dmgBonus: skillParam_gen.burst[b++],
  },
  sprint: {
    active_stam: skillParam_gen?.sprint?.[sp++]?.[0],
    drain_stam: skillParam_gen?.sprint?.[sp++]?.[0],
  },
  passive1: {
    torrentDuration: skillParam_gen.passive1[p1++][0],
    phantomDuration: skillParam_gen.passive1[p1++][0],
    percentage: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    unknown: skillParam_gen.passive2[p2++][0], // what is this?
    percentage: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    duration: skillParam_gen.lockedPassive![0][0],
    maxStacks: skillParam_gen.lockedPassive![1][0],
    vaporize_dmg_: skillParam_gen.lockedPassive![2][0],
    omenExt: skillParam_gen.lockedPassive![3][0],
    maxExtTimes: skillParam_gen.lockedPassive![4][0],
    extCd: skillParam_gen.lockedPassive![5][0],
  },
  constellation1: {
    electrocharged_dmg_: skillParam_gen.constellation1[0],
    vaporize_dmg_: skillParam_gen.constellation1[1],
    hydro_swirl_dmg_: skillParam_gen.constellation1[2],
    frozenExtension: skillParam_gen.constellation1[3],
    unknown: skillParam_gen.constellation1[4], // what is this?
    duration: skillParam_gen.constellation1[5],
    bonusEffect: skillParam_gen.constellation1[6],
    lunarcrystallize_dmg_: skillParam_gen.constellation1[7],
  },
  constellation2: {
    caChance: skillParam_gen.constellation2[0],
    unknown1: skillParam_gen.constellation2[1],
    extraCaDur: skillParam_gen.constellation2[2],
    extraCaCd: skillParam_gen.constellation2[3],
    eleMas: skillParam_gen.constellation2[4],
    eleMasDuration: skillParam_gen.constellation2[5],
  },
  constellation4: {
    critRateInc: Math.abs(skillParam_gen.constellation4[0]), // why do they even keep this as a negative??
    hexCritDMG_: skillParam_gen.constellation4[1],
  },
  constellation6: {
    unknown: skillParam_gen.constellation6[0], // what is this?
    dmgBonus: skillParam_gen.constellation6[1],
    maxDmgBonus: skillParam_gen.constellation6[2],
    duration: skillParam_gen.constellation6[3],
    addlCaMult: skillParam_gen.constellation6[4],
  },
} as const

export const [condOmenPath, condOmen] = cond(key, 'Omen')
export const all_dmg_ = equal(
  'on',
  condOmen,
  subscript(input.total.burstIndex, dm.burst.dmgBonus, { unit: '%' })
)

export const [condPoSPath, condPoS] = cond(key, 'ProphecyOfSubmersion')
export const electrocharged_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal('on', condPoS, percent(dm.constellation1.electrocharged_dmg_))
  ),
  { path: 'electrocharged_dmg_', isTeamBuff: true }
)
export const lunarcharged_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal('on', condPoS, percent(dm.constellation1.electrocharged_dmg_))
  ),
  { path: 'lunarcharged_dmg_', isTeamBuff: true }
)
export const swirl_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal('on', condPoS, percent(dm.constellation1.hydro_swirl_dmg_))
  ),
  { path: 'swirl_dmg_', isTeamBuff: true }
)
export const vaporize_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal('on', condPoS, percent(dm.constellation1.vaporize_dmg_))
  ),
  { path: 'vaporize_dmg_', isTeamBuff: true }
)
export const lunarcrystallize_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal('on', condPoS, percent(dm.constellation1.lunarcrystallize_dmg_))
  ),
  { path: 'lunarcrystallize_dmg_', isTeamBuff: true }
)

export const critRate_ = greaterEq(
  input.constellation,
  4,
  equal(condOmen, 'on', percent(dm.constellation4.critRateInc))
)

export const [condRoCPath, condRoC] = cond(key, 'RhetoricsOfCalamitas')
export const charged_dmg_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condRoC,
    objKeyMap(range(1, 3), (i) => percent(i * dm.constellation6.dmgBonus)),
    0
  )
)

export const [condLockStacksPath, condLockStacks] = cond(key, 'lockStacks')
export const lockStacksArr = range(1, dm.lockedPassive.maxStacks)
const lockStacks = lookup(
  condLockStacks,
  objKeyMap(lockStacksArr, (stack) => constant(stack)),
  naught
)
export const lockStacks_vaporize_dmg_disp = equal(
  condLockHomework,
  'on',
  greaterEq(
    tally.hexerei,
    2,
    prod(percent(dm.lockedPassive.vaporize_dmg_), lockStacks)
  )
)
const lockStacks_vaporize_dmg_ = unequal(
  target.charKey,
  key,
  lockStacks_vaporize_dmg_disp
)

export const lockC1_electrocharged_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condLockHomework,
      'on',
      equal(
        condPoS,
        'on',
        dm.constellation1.electrocharged_dmg_ * dm.constellation1.bonusEffect
      )
    )
  ),
  { path: 'electrocharged_dmg_', isTeamBuff: true }
)
const lockC1_electrocharged_dmg_ = unequal(
  input.activeCharKey,
  target.charKey,
  lockC1_electrocharged_dmg_disp
)

export const lockC1_lunarcharged_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condLockHomework,
      'on',
      equal(
        condPoS,
        'on',
        dm.constellation1.electrocharged_dmg_ * dm.constellation1.bonusEffect
      )
    )
  ),
  { path: 'lunarcharged_dmg_', isTeamBuff: true }
)
const lockC1_lunarcharged_dmg_ = unequal(
  input.activeCharKey,
  target.charKey,
  lockC1_lunarcharged_dmg_disp
)

export const lockC1_vaporize_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condLockHomework,
      'on',
      equal(
        condPoS,
        'on',
        dm.constellation1.vaporize_dmg_ * dm.constellation1.bonusEffect
      )
    )
  ),
  { path: 'vaporize_dmg_', isTeamBuff: true }
)
const lockC1_vaporize_dmg_ = unequal(
  input.activeCharKey,
  target.charKey,
  lockC1_vaporize_dmg_disp
)

export const lockC1_hydro_swirl_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condLockHomework,
      'on',
      equal(
        condPoS,
        'on',
        dm.constellation1.hydro_swirl_dmg_ * dm.constellation1.bonusEffect
      )
    )
  ),
  { path: 'swirl_dmg_', isTeamBuff: true }
)
const lockC1_hydro_swirl_dmg_ = unequal(
  input.activeCharKey,
  target.charKey,
  lockC1_hydro_swirl_dmg_disp
)

export const lockC1_lunarcrystallize_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condLockHomework,
      'on',
      equal(
        condPoS,
        'on',
        dm.constellation1.lunarcrystallize_dmg_ * dm.constellation1.bonusEffect
      )
    )
  ),
  { path: 'lunarcrystallize_dmg_', isTeamBuff: true }
)
const lockC1_lunarcrystallize_dmg_ = unequal(
  input.activeCharKey,
  target.charKey,
  lockC1_lunarcrystallize_dmg_disp
)

export const [condLockC2Chargedpath, condLockC2Charged] = cond(
  key,
  'lockC2Charged'
)
export const lockC2Charged_eleMas = greaterEq(
  input.constellation,
  2,
  equal(
    condLockHomework,
    'on',
    equal(condLockC2Charged, 'on', dm.constellation2.eleMas)
  )
)

const lockC4OmenHex_critDMG_disp = greaterEq(
  input.constellation,
  4,
  equal(
    condLockHomework,
    'on',
    equal(condOmen, 'on', dm.constellation4.hexCritDMG_)
  )
)
export const lockC4OmenHex_critDMG_ = infoMut(
  equal(target.flags.isHexerei, 1, lockC4OmenHex_critDMG_disp),
  { path: 'critDMG_', isTeamBuff: true }
)

export const lockC6Omen_charged_mult_ = sum(
  one,
  greaterEq(
    input.constellation,
    6,
    equal(
      condOmen,
      'on',
      equal(condLockHomework, 'on', percent(dm.constellation6.addlCaMult))
    )
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode(
      'atk',
      dm.charged.dmg,
      'charged',
      undefined,
      lockC6Omen_charged_mult_
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dot: dmgNode('atk', dm.skill.dot, 'skill'),
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      prod(
        dmgNode('atk', dm.skill.dmg, 'skill'),
        percent(dm.passive1.percentage)
      )
    ),
  },
  passive2: {
    hydro_dmg_: greaterEq(
      input.asc,
      4,
      prod(input.premod.enerRech_, percent(dm.passive2.percentage))
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    charged_dmg_,
    hydro_dmg_: dmgFormulas.passive2.hydro_dmg_,
  },
  teamBuff: {
    premod: {
      all_dmg_,
      electrocharged_dmg_: sum(electrocharged_dmg_, lockC1_electrocharged_dmg_),
      lunarcharged_dmg_: sum(lunarcharged_dmg_, lockC1_lunarcharged_dmg_),
      swirl_dmg_: sum(swirl_dmg_, lockC1_hydro_swirl_dmg_),
      vaporize_dmg_: sum(
        vaporize_dmg_,
        lockStacks_vaporize_dmg_,
        lockC1_vaporize_dmg_
      ),
      lunarcrystallize_dmg_: sum(
        lunarcrystallize_dmg_,
        lockC1_lunarcrystallize_dmg_
      ),
      critRate_,
      eleMas: lockC2Charged_eleMas,
      critDMG_: lockC4OmenHex_critDMG_,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
