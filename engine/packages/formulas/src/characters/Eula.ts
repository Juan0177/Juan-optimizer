import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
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
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Eula' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0,
  p1 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5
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
    icewhirl: skillParam_gen.skill[s++],
    physResDec: skillParam_gen.skill[s++],
    cryoResDec: skillParam_gen.skill[s++],
    resDecDuration: skillParam_gen.skill[s++][0],
    pressCd: skillParam_gen.skill[s++][0],
    holdCd: skillParam_gen.skill[s++][0],
    defBonus: skillParam_gen.skill[s++][0],
    unknown: skillParam_gen.skill[s++][0], // combined cooldown?
    physResDecNegative: skillParam_gen.skill[s++],
    cryoResDecNegative: skillParam_gen.skill[s++],
    grimheartDuration: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    lightfallDmg: skillParam_gen.burst[b++],
    dmgPerStack: skillParam_gen.burst[b++],
    maxStack: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    percentage: skillParam_gen.passive1[p1++][0],
  },
  constellation1: {
    physInc: skillParam_gen.constellation1[0],
  },
  constellation4: {
    dmgInc: skillParam_gen.constellation4[0],
  },
} as const

export const [condGrimheartStacksPath, condGrimheartStacks] = cond(
  key,
  'Grimheart'
)
export const [condGrimheartConsumedPath, condGrimheartConsumed] = cond(
  key,
  'grimheartConsumed'
)
export const [condLightfallSwordPath, condLightfallSword] = cond(
  key,
  'LightfallSword'
)
export const [condC4Path, condC4] = cond(key, 'LightfallSwordC4')
export const [condTidalIllusionPath, condTidalIllusion] = cond(
  key,
  'TidalIllusion'
)

export const lightfallSwordStacks = range(1, 30)
export const lightfallSwordBonusScaling = prod(
  infoMut(subscript(input.total.burstIndex, dm.burst.dmgPerStack), {
    name: ct.ch('burstC.bonusScaling'),
    unit: '%',
    variant: 'physical',
  }),
  infoMut(
    lookup(
      condLightfallSword,
      objKeyMap(lightfallSwordStacks, (stack) => constant(stack)),
      naught
    ),
    { name: ct.ch('burstC.name') }
  )
)

export const def_ = lookup(
  condGrimheartStacks,
  {
    stack1: percent(dm.skill.defBonus),
    stack2: percent(2 * dm.skill.defBonus),
  },
  naught
)
export const cryo_enemyRes_ = equal(
  'on',
  condGrimheartConsumed,
  subscript(input.total.skillIndex, dm.skill.cryoResDecNegative)
)
export const physical_enemyRes_ = equal(
  'on',
  condGrimheartConsumed,
  subscript(input.total.skillIndex, dm.skill.physResDecNegative)
)
export const physical_dmg_ = greaterEq(
  input.constellation,
  1,
  equal('on', condTidalIllusion, percent(dm.constellation1.physInc))
)

export const c4_sword_dmg_ = infoMut(
  infoMut(
    greaterEq(
      input.constellation,
      4,
      enemyHpUptime(condC4, 'on', dm.constellation4.dmgInc)
    ),
    { name: ct.ch('c4C.dmgBonus') }
  ),
  { unit: '%', variant: 'physical' }
)
const lightSwordAdditional: Data = {
  premod: { burst_dmg_: c4_sword_dmg_ },
  hit: { ele: constant('physical') },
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
    press: dmgNode('atk', dm.skill.press, 'skill'),
    hold: dmgNode('atk', dm.skill.hold, 'skill'),
    icewhirl: dmgNode('atk', dm.skill.icewhirl, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    lightFallSwordNew: customDmgNode(
      prod(
        sum(
          subscript(input.total.burstIndex, dm.burst.lightfallDmg, {
            unit: '%',
          }),
          lightfallSwordBonusScaling
        ),
        input.total.atk
      ),
      'burst',
      lightSwordAdditional
    ),
  },
  passive1: {
    shatteredLightfallSword: greaterEq(
      input.asc,
      1,
      prod(
        dmgNode(
          'atk',
          dm.burst.lightfallDmg,
          'burst',
          lightSwordAdditional,
          percent(dm.passive1.percentage)
        )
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
    def_,
    physical_dmg_,
  },
  // Icetide Vortex's RES decrease is on the enemy: every party member's DMG benefits
  teamBuff: {
    premod: {
      cryo_enemyRes_,
      physical_enemyRes_,
    },
  },
})
