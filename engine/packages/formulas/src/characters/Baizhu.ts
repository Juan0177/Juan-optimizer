import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  min,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Baizhu' satisfies CharacterKey
const elementKey = 'dendro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3x2
      skillParam_gen.auto[++a], // 4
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
    healHp: skillParam_gen.skill[s++],
    healBase: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    shieldHp: skillParam_gen.burst[b++],
    shieldBase: skillParam_gen.burst[b++],
    shieldDuration: skillParam_gen.burst[b++][0],
    shieldInterval: skillParam_gen.burst[b++][0],
    healHp: skillParam_gen.burst[b++],
    healBase: skillParam_gen.burst[b++],
    veinDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    hpThresh_: skillParam_gen.passive1[0][0],
    heal_: skillParam_gen.passive1[1][0],
    dendro_dmg_: skillParam_gen.passive1[2][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    burningBloom_dmg_: skillParam_gen.passive2[1][0],
    aggSpread_dmg_: skillParam_gen.passive2[2][0],
    maxHp: skillParam_gen.passive2[3][0],
    lunarbloom_dmg_: skillParam_gen.passive2[4][0],
  },
  passive3: {
    heal: skillParam_gen?.passive3?.[0]?.[0] ?? 0,
  },
  constellation2: {
    atkAmount: skillParam_gen.constellation2[0],
    dmg: skillParam_gen.constellation2[1],
    heal: skillParam_gen.constellation2[2],
    cd: skillParam_gen.constellation2[3],
  },
  constellation4: {
    eleMas: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    healChance: skillParam_gen.constellation6[0],
    vein_dmgInc: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1HpStatusPath, condA1HpStatus] = cond(key, 'a1HpStatus')
export const a1Below_heal_ = greaterEq(
  input.asc,
  1,
  equal(condA1HpStatus, 'below', dm.passive1.heal_)
)
export const a1Above_dendro_dmg_ = greaterEq(
  input.asc,
  1,
  equal(condA1HpStatus, 'above', dm.passive1.dendro_dmg_)
)

export const [condA4AfterHealPath, condA4AfterHeal] = cond(key, 'a4AfterHeal')
const a4BurningBloom_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4AfterHeal,
    'on',
    min(
      (dm.passive2.maxHp / 1000) * dm.passive2.burningBloom_dmg_,
      prod(percent(dm.passive2.burningBloom_dmg_), input.total.hp, 1 / 1000)
    )
  )
)
const a4AggSpread_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4AfterHeal,
    'on',
    min(
      (dm.passive2.maxHp / 1000) * dm.passive2.aggSpread_dmg_,
      prod(percent(dm.passive2.aggSpread_dmg_), input.total.hp, 1 / 1000)
    )
  )
)
const a4lunarBloom_dmg_ = greaterEq(
  input.asc,
  4,
  equal(
    condA4AfterHeal,
    'on',
    min(
      (dm.passive2.maxHp / 1000) * dm.passive2.lunarbloom_dmg_,
      prod(percent(dm.passive2.lunarbloom_dmg_), input.total.hp, 1 / 1000)
    )
  )
)

export const [condC4AfterBurstPath, condC4AfterBurst] = cond(
  key,
  'c4AfterBurst'
)
export const c4AfterBurst_eleMas = greaterEq(
  input.constellation,
  4,
  equal(condC4AfterBurst, 'on', dm.constellation4.eleMas)
)

const burstShield = shieldNodeTalent(
  'hp',
  dm.burst.shieldHp,
  dm.burst.shieldBase,
  'burst'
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
    heal: healNodeTalent('hp', dm.skill.healHp, dm.skill.healBase, 'skill'),
  },
  burst: {
    shield: burstShield,
    shield_dendro: shieldElement('dendro', burstShield),
    heal: healNodeTalent('hp', dm.burst.healHp, dm.burst.healBase, 'burst'),
    dmg: dmgNode('atk', dm.burst.veinDmg, 'burst'),
  },
  passive2: {
    burning_dmg_: a4BurningBloom_dmg_,
    bloom_dmg_: { ...a4BurningBloom_dmg_ },
    hyperbloom_dmg_: { ...a4BurningBloom_dmg_ },
    burgeon_dmg_: { ...a4BurningBloom_dmg_ },
    aggravate_dmg_: a4AggSpread_dmg_,
    spread_dmg_: { ...a4AggSpread_dmg_ },
    lunarbloom_dmg_: a4lunarBloom_dmg_,
  },
  passive3: {
    heal: customHealNode(prod(percent(dm.passive3.heal), input.total.hp)),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.dmg), input.total.atk),
        'skill',
        { hit: { ele: constant(elementKey) } }
      )
    ),
    heal: greaterEq(
      input.constellation,
      2,
      healNode(
        'hp',
        prod(
          subscript(input.total.skillIndex, dm.skill.healHp, { unit: '%' }),
          percent(dm.constellation2.heal)
        ),
        prod(
          subscript(input.total.skillIndex, dm.skill.healBase),
          percent(dm.constellation2.heal)
        )
      )
    ),
  },
  constellation6: {
    vein_dmgInc: greaterEq(
      input.constellation,
      6,
      prod(percent(dm.constellation6.vein_dmgInc), input.total.hp)
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    heal_: a1Below_heal_,
    dendro_dmg_: a1Above_dendro_dmg_,
    burst_dmgInc: dmgFormulas.constellation6.vein_dmgInc,
  },
  teamBuff: {
    premod: {
      eleMas: c4AfterBurst_eleMas,
      ...dmgFormulas.passive2,
    },
  },
})
