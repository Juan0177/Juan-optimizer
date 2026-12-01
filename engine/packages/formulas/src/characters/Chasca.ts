import { objKeyMap, objKeyValMap } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Chasca' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    activationDmg: skillParam_gen.skill[s++],
    pressDmg: skillParam_gen.skill[s++],
    shellDmg: skillParam_gen.skill[s++],
    shiningShellDmg: skillParam_gen.skill[s++],
    nsPointLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    galesplittingDmg: skillParam_gen.burst[b++],
    shellDmg: skillParam_gen.burst[b++],
    radiantDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    chances: [
      skillParam_gen.passive1[0][0],
      skillParam_gen.passive1[1][0],
      skillParam_gen.passive1[2][0],
    ],
    shining_dmg_: [
      -1,
      skillParam_gen.passive1[3][0],
      skillParam_gen.passive1[4][0],
      skillParam_gen.passive1[5][0],
    ] as number[],
  },
  passive2: {
    dmg: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    addlChance: skillParam_gen.constellation1[0],
    nsPointConsumption: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    dmg: skillParam_gen.constellation4[1],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
  },
} as const

export const phecElements = min(
  sum(
    ...absorbableEle.map((ele) => greaterEq(tally[ele], 1, 1)),
    greaterEq(input.constellation, 2, 1)
  ),
  3
)
export const [condA1InMultitargetPath, condA1InMultitarget] = cond(
  key,
  'a1InMultitarget'
)
export const a1InMultitarget_shining_dmg_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      condA1InMultitarget,
      'on',
      greaterEq(
        phecElements,
        1,
        subscript(phecElements, dm.passive1.shining_dmg_)
      )
    )
  ),
  { unit: '%' }
)

export const [condC6FatalRoundsPath, condC6FatalRounds] = cond(
  key,
  'c6FatalRounds'
)
export const c6FatalRounds_multi_critDMG_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6FatalRounds, 'on', dm.constellation6.critDMG_)
  ),
  { unit: '%' }
)
const multiFireAddl = { premod: { critDMG_: c6FatalRounds_multi_critDMG_ } }
const shiningAddl = {
  premod: {
    charged_dmg_: a1InMultitarget_shining_dmg_,
    critDMG_: c6FatalRounds_multi_critDMG_,
  },
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', hitEle[ele]),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    activationDmg: dmgNode('atk', dm.skill.activationDmg, 'skill'),
    pressDmg: dmgNode(
      'atk',
      dm.skill.pressDmg,
      'normal',
      hitEle[ele],
      undefined,
      'skill'
    ),
    // C6 Fatal Rounds: +120% CRIT DMG on the Multitarget Fire's Shadowhunt and Shining shells
    shellDmg: dmgNode(
      'atk',
      dm.skill.shellDmg,
      'charged',
      { ...hitEle[ele], ...multiFireAddl },
      undefined,
      'skill'
    ),
    ...objKeyValMap(absorbableEle, (eleKey) => [
      `shiningShellDmg_${eleKey}`,
      dmgNode(
        'atk',
        dm.skill.shiningShellDmg,
        'charged',
        {
          ...hitEle[eleKey],
          ...shiningAddl,
        },
        undefined,
        'skill'
      ),
    ]),
  },
  burst: {
    galeSplittingDmg: dmgNode('atk', dm.burst.galesplittingDmg, 'burst'),
    shellDmg: dmgNode('atk', dm.burst.shellDmg, 'burst'),
    ...objKeyValMap(absorbableEle, (eleKey) => [
      `radiantDmg_${eleKey}`,
      dmgNode('atk', dm.burst.radiantDmg, 'burst', hitEle[eleKey]),
    ]),
  },
  passive2: {
    anemo: greaterEq(
      input.asc,
      4,
      dmgNode(
        'atk',
        dm.skill.shellDmg,
        'charged',
        hitEle[ele],
        percent(dm.passive2.dmg),
        'skill'
      )
    ),
    ...objKeyMap(absorbableEle, (eleKey) =>
      greaterEq(
        input.asc,
        4,
        dmgNode(
          'atk',
          dm.skill.shiningShellDmg,
          'charged',
          hitEle[eleKey],
          percent(dm.passive2.dmg),
          'skill'
        )
      )
    ),
  },
  constellation2: objKeyMap(absorbableEle, (eleKey) =>
    greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.dmg), input.total.atk),
        'charged',
        hitEle[eleKey]
      )
    )
  ),
  constellation4: {
    ...objKeyMap(absorbableEle, (eleKey) =>
      greaterEq(
        input.constellation,
        4,
        customDmgNode(
          prod(
            percent(dm.constellation4.dmg * dm.constellation2.dmg),
            input.total.atk
          ),
          'charged',
          hitEle[eleKey]
        )
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC5,
    skillBoost: nodeC3,
  },
})
