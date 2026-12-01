import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Fischl' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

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
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    ozDmg: skillParam_gen.skill[s++],
    summonDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    dmg: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    atk_duration: skillParam_gen.lockedPassive![0][0],
    atk_: skillParam_gen.lockedPassive![1][0],
    eleMasDuration: skillParam_gen.lockedPassive![2][0],
    eleMas: skillParam_gen.lockedPassive![3][0],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
    regen: skillParam_gen.constellation4[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    lockIncrease_: skillParam_gen.constellation6[2],
    lockDuration: skillParam_gen.constellation6[3],
  },
} as const

export const [condLockC6OzPath, condLockC6Oz] = cond(key, 'lockC6Oz')
const c6HexMult = sum(
  constant(1),
  greaterEq(
    input.constellation,
    6,
    equal(condLockC6Oz, 'on', dm.constellation6.lockIncrease_)
  )
)
export const [condLockOverloadPath, condLockOverload] = cond(
  key,
  'lockOverload'
)
export const lockOverload_atk_disp = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(condLockOverload, 'on', prod(c6HexMult, dm.lockedPassive.atk_))
  )
)
const lockOverload_atk_self = { ...lockOverload_atk_disp }
const lockOverload_atk_active = equal(
  input.activeCharKey,
  target.charKey,
  unequal(input.activeCharKey, key, lockOverload_atk_disp)
)

export const [condLockEcLcPath, condLockEcLc] = cond(key, 'lockEcLc')
export const lockEcLc_eleMasDisp = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(condLockEcLc, 'on', prod(c6HexMult, dm.lockedPassive.eleMas))
  )
)
const lockEcLc_eleMasSelf = { ...lockEcLc_eleMasDisp }
const lockEcLc_eleMasActive = equal(
  input.activeCharKey,
  target.charKey,
  unequal(input.activeCharKey, key, lockEcLc_eleMasDisp)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('electro') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    ozDmg: dmgNode('atk', dm.skill.ozDmg, 'skill'),
    summonDmg: customDmgNode(
      prod(
        infoMut(
          sum(
            subscript(input.total.skillIndex, dm.skill.summonDmg, {
              unit: '%',
            }),
            greaterEq(input.constellation, 2, percent(dm.constellation2.dmg))
          ),
          { asConst: true, unit: '%' }
        ),
        input.total.atk
      ),
      'skill',
      { hit: { ele: constant('electro') } }
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive1: {
    aimedChargedOz: greaterEq(
      input.asc,
      1,
      dmgNode(
        'atk',
        dm.charged.aimedCharged,
        'charged',
        {
          hit: { ele: constant('electro') },
        },
        percent(dm.passive1.dmg)
      )
    ),
  },
  passive2: {
    dmg: greaterEq(
      input.asc,
      4,
      customDmgNode(prod(input.total.atk, percent(dm.passive2.dmg)), 'skill', {
        hit: { ele: constant('electro') },
      })
    ),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation1.dmg)),
        'normal',
        { hit: { ele: constant('physical') } }
      )
    ),
  },
  constellation4: {
    burstAdditionalDmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation4.dmg)),
        'burst',
        { hit: { ele: constant('electro') } }
      )
    ),
    burstRegen: greaterEq(
      input.constellation,
      4,
      customHealNode(prod(input.total.hp, percent(dm.constellation4.regen)))
    ),
  },
  constellation6: {
    ozActiveCharDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation6.dmg)),
        'skill',
        { hit: { ele: constant('electro') } }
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
    atk_: lockOverload_atk_self,
    eleMas: lockEcLc_eleMasSelf,
  },
  teamBuff: {
    premod: {
      atk_: lockOverload_atk_active,
      eleMas: lockEcLc_eleMasActive,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
