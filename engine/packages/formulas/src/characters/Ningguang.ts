import { allElementKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Ningguang' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0
export const dm = {
  normal: {
    hitArr: [skillParam_gen.auto[a++]],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    jadeDmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    screenHpMod: skillParam_gen.skill[s++], // 100% + skillParam_gen.skill[s++] * 100
    skillDmg: skillParam_gen.skill[s++],
    screenHp: skillParam_gen.skill[s++], // screenHp * 100%
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmgPerGem: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    geoDmgBonus_: skillParam_gen.passive2[p1++][0],
    duration: skillParam_gen.passive2[p1++][0],
  },
} as const

export const [condA4Path, condA4] = cond(key, 'Ascension4') // 12% Geo DMG bonus after passing through the Jade Screen
export const [condC4Path, condC4] = cond(key, 'Constellation4')

export const nodeA4GeoDmgBonus_ = greaterEq(
  input.asc,
  4,
  equal(condA4, 'on', percent(dm.passive2.geoDmgBonus_))
)

export const nodesC4 = Object.fromEntries(
  allElementKeys.map((ele) => [
    `${ele}_res_`,
    greaterEq(input.constellation, 4, equal(condC4, 'on', percent(0.1))),
  ])
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    baseDmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    jadeDmg: dmgNode('atk', dm.charged.jadeDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    screenHp: prod(
      subscript(input.total.skillIndex, dm.skill.screenHp, { unit: '%' }),
      input.total.hp
    ),
    dmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
  },
  burst: {
    gemDmg: dmgNode('atk', dm.burst.dmgPerGem, 'burst'),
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
      geo_dmg_: nodeA4GeoDmgBonus_,
      ...nodesC4,
    },
  },
})
