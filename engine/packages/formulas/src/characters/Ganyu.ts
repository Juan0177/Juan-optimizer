import { range } from '@genshin-optimizer/common/util'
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
  percent,
  prod,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Ganyu' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5
      skillParam_gen.auto[a++], // 6
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
    frostflake: skillParam_gen.auto[a++],
    frostflakeBloom: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    inheritedHp: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[p1++][0],
    critRateInc: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    cryoDmgBonus: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    opCryoRes: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    enerRegen: skillParam_gen.constellation1[2],
  },
} as const

export const [condA1Path, condA1] = cond(key, 'A1')
export const [condA4Path, condA4] = cond(key, 'A4')
export const [condC1Path, condC1] = cond(key, 'C1')
export const [condC4Path, condC4] = cond(key, 'C4')
export const cryo_enemyRes_ = greaterEq(
  input.constellation,
  1,
  equal('on', condC1, percent(dm.constellation1.opCryoRes))
)
export const cryo_dmg_disp = infoMut(
  greaterEq(
    input.asc,
    4,
    equal('on', condA4, percent(dm.passive2.cryoDmgBonus))
  ),
  { path: 'cryo_dmg_' }
)
const cryo_dmg_ = equal(input.activeCharKey, target.charKey, cryo_dmg_disp)
export const all_dmg_ = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4,
    Object.fromEntries(range(1, 5).map((i) => [i, percent(0.05 * i)])),
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('cryo') },
    }),
    frostflake: dmgNode('atk', dm.charged.frostflake, 'charged', {
      premod: {
        critRate_: greaterEq(
          input.asc,
          1,
          equal(condA1, 'on', percent(dm.passive1.critRateInc))
        ),
      },
      hit: { ele: constant('cryo') },
    }),
    frostflakeBloom: dmgNode('atk', dm.charged.frostflakeBloom, 'charged', {
      premod: {
        critRate_: greaterEq(
          input.asc,
          1,
          equal(condA1, 'on', percent(dm.passive1.critRateInc))
        ),
      },
      hit: { ele: constant('cryo') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    inheritedHp: prod(
      subscript(input.total.skillIndex, dm.skill.inheritedHp),
      input.total.hp
    ),
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
  },
  teamBuff: {
    premod: {
      cryo_dmg_,
      all_dmg_,
      cryo_enemyRes_,
    },
  },
})
infoMut(dmgFormulas.skill.inheritedHp, { variant: 'heal' })
