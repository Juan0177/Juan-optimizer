import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  min,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Emilie' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3
      skillParam_gen.auto[++a], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    level1Dmg: skillParam_gen.skill[s++],
    level2Dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    thornDmg: skillParam_gen.skill[s++],
    thornInterval: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    level3Dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg: skillParam_gen.passive1[0][0],
  },
  passive2: {
    burn_dmg_: skillParam_gen.passive2[0][0],
    max_burn_dmg_: skillParam_gen.passive2[1][0],
  },
  passive3: {
    burn_res_: skillParam_gen.passive3![0][0],
  },
  constellation1: {
    triggerInterval: skillParam_gen.constellation1[0],
    dmg_: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dendro_enemyRes_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[0],
    triggerIntervalReduce: skillParam_gen.constellation4[1],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    maxTriggers: skillParam_gen.constellation6[1],
    dmg: skillParam_gen.constellation6[2],
    cd: skillParam_gen.constellation6[3],
  },
} as const

export const [condA4BurningPath, condA4Burning] = cond(key, 'a4Burning')
export const a4_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4Burning,
    'on',
    min(
      prod(input.total.atk, 1 / 1000, percent(dm.passive2.burn_dmg_)),
      percent(dm.passive2.max_burn_dmg_)
    )
  )
)

export const c1_skill_dmg_ = greaterEq(
  input.constellation,
  1,
  dm.constellation1.dmg_
)
export const c1_a1_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    greaterEq(input.asc, 1, dm.constellation1.dmg_)
  ),
  { unit: '%' }
)

export const [condC2HitPath, condC2Hit] = cond(key, 'c2Hit')
export const c2Hit_dendro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Hit, 'on', percent(-dm.constellation2.dendro_enemyRes_))
)

export const [condC6FragrancePath, condC6Fragrance] = cond(key, 'c6Fragrance')
const c6_infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr(condC6Fragrance, 'on', 'dendro')
)
export const c6_normal_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condC6Fragrance,
    'on',
    prod(percent(dm.constellation6.dmg), input.total.atk)
  )
)
export const c6_charged_dmgInc = { ...c6_normal_dmgInc }

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    level1Dmg: dmgNode('atk', dm.skill.level1Dmg, 'skill'),
    level2Dmg: dmgNode('atk', dm.skill.level2Dmg, 'skill'),
    thornDmg: dmgNode('atk', dm.skill.thornDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    level3Dmg: dmgNode('atk', dm.burst.level3Dmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      customDmgNode(
        prod(percent(dm.passive1.dmg), input.total.atk),
        'elemental',
        { hit: { ele: constant('dendro') }, premod: { all_dmg_: c1_a1_dmg_ } }
      )
    ),
  },
  passive2: {
    a4_dmg_,
  },
  constellation6: {
    c6_normal_dmgInc,
    c6_charged_dmgInc,
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    normal_dmgInc: c6_normal_dmgInc,
    charged_dmgInc: c6_charged_dmgInc,
    all_dmg_: a4_dmg_,
    skill_dmg_: c1_skill_dmg_,
  },
  teamBuff: {
    premod: {
      dendro_enemyRes_: c2Hit_dendro_enemyRes_,
    },
  },
  infusion: {
    nonOverridableSelf: c6_infusion,
  },
})
infoMut(dmgFormulas.skill.level2Dmg, { multi: 2 })
