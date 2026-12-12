import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Razor' satisfies CharacterKey
const elementKey = 'electro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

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
    press: skillParam_gen.skill[s++],
    hold: skillParam_gen.skill[s++],
    erBonus: skillParam_gen.skill[s++][0],
    enerRegen: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    pressCd: skillParam_gen.skill[s++][0],
    holdCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    companionDmg: skillParam_gen.burst[b++],
    atkSpdBonus: skillParam_gen.burst[b++],
    electroResBonus: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cdRed: 0.18,
  },
  passive2: {
    enerThreshold: 0.5,
    erInc: 0.3,
  },
  passive3: {
    sprintStaminaDec: 0.2,
  },
  lockedPassive: {
    burst_dmgInc: skillParam_gen.lockedPassive![0][0],
    dmg: skillParam_gen.lockedPassive![1][0],
    energyRegen: skillParam_gen.lockedPassive![2][0],
    cd: skillParam_gen.lockedPassive![3][0],
  },
  constellation1: {
    allDmgInc: 0.1,
    duration: 8,
  },
  constellation2: {
    hpThreshold: 0.3,
    critRateInc: 0.1,
  },
  constellation4: {
    defDec: 0.15,
    duration: 7,
  },
  constellation6: {
    dmg: 1,
    electroSigilGenerated: 1,
    cd: 10,
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const [condElectroSigilPath, condElectroSigil] = cond(
  key,
  'ElectroSigil'
)
export const [condTheWolfWithinPath, condTheWolfWithin] = cond(
  key,
  'TheWolfWithin'
)
export const [condA4Path, condA4] = cond(key, 'A4')
export const [condC1Path, condC1] = cond(key, 'C1')
export const [condC2Path, condC2] = cond(key, 'C2')
export const [condC4Path, condC4] = cond(key, 'C4')

export const enerRechElectroSigil_ = lookup(
  condElectroSigil,
  objKeyMap(range(1, 3), (i) => prod(i, percent(dm.skill.erBonus))),
  naught,
  { path: 'enerRech_' }
)
export const electro_res_ = equal(
  'on',
  condTheWolfWithin,
  percent(dm.burst.electroResBonus)
)
export const atkSPD_ = equal(
  'on',
  condTheWolfWithin,
  subscript(input.total.burstIndex, dm.burst.atkSpdBonus, { unit: '%' })
)
export const enerRechA4_ = greaterEq(
  input.asc,
  4,
  equal('on', condA4, percent(dm.passive2.erInc, { path: 'enerRech_' }))
)
export const all_dmg_ = greaterEq(
  input.constellation,
  1,
  equal('on', condC1, percent(dm.constellation1.allDmgInc))
)
export const critRate_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    enemyHpUptime(condC2, 'on', percent(dm.constellation2.critRateInc))
  ),
  { path: 'critRate_' }
)
export const enemyDefRed_ = greaterEq(
  input.constellation,
  4,
  equal('on', condC4, percent(dm.constellation4.defDec))
)

export const lock_burst_dmgInc = equal(
  condLockHomework,
  'on',
  prod(percent(dm.lockedPassive.burst_dmgInc), input.total.atk)
)
const companion_addl = {
  premod: {
    burst_dmgInc: lock_burst_dmgInc,
  },
}

export const [condLockC6SigilPath, condLockC6Sigil] = cond(key, 'lockC6Sigil')
export const lockC6Sigil_critRate_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockHomework,
      'on',
      equal(condLockC6Sigil, 'on', dm.constellation6.critRate_)
    )
  ),
  { path: 'critRate_' }
)
export const lockC6Sigil_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condLockHomework,
    'on',
    equal(condLockC6Sigil, 'on', dm.constellation6.critDMG_)
  )
)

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
    press: dmgNode('atk', dm.skill.press, 'skill'),
    hold: dmgNode('atk', dm.skill.hold, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    companionDmg1: customDmgNode(
      prod(
        prod(
          subscript(input.total.autoIndex, dm.normal.hitArr[0]),
          subscript(input.total.burstIndex, dm.burst.companionDmg)
        ),
        input.total.atk
      ),
      'burst',
      companion_addl
    ),
    companionDmg2: customDmgNode(
      prod(
        prod(
          subscript(input.total.autoIndex, dm.normal.hitArr[1]),
          subscript(input.total.burstIndex, dm.burst.companionDmg)
        ),
        input.total.atk
      ),
      'burst',
      companion_addl
    ),
    companionDmg3: customDmgNode(
      prod(
        prod(
          subscript(input.total.autoIndex, dm.normal.hitArr[2]),
          subscript(input.total.burstIndex, dm.burst.companionDmg)
        ),
        input.total.atk
      ),
      'burst',
      companion_addl
    ),
    companionDmg4: customDmgNode(
      prod(
        prod(
          subscript(input.total.autoIndex, dm.normal.hitArr[3]),
          subscript(input.total.burstIndex, dm.burst.companionDmg)
        ),
        input.total.atk
      ),
      'burst',
      companion_addl
    ),
  },
  lockedPassive: {
    dmg: greaterEq(
      tally.hexerei,
      2,
      equal(
        condLockHomework,
        'on',
        customDmgNode(
          prod(percent(dm.lockedPassive.dmg), input.total.atk),
          'elemental',
          { hit: { ele: constant('electro') } }
        )
      )
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    enerRech_: sum(enerRechElectroSigil_, enerRechA4_),
    electro_res_,
    atkSPD_,
    all_dmg_,
    critRate_: sum(critRate_, lockC6Sigil_critRate_),
    critDMG_: lockC6Sigil_critDMG_,
  },
  teamBuff: {
    premod: {
      enemyDefRed_,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
