import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  lookup,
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

export const key = 'Keqing' satisfies CharacterKey
export const elementKey = 'electro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4.1
      skillParam_gen.auto[a++], // 4.2
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1
    dmg2: skillParam_gen.auto[a++], // 2
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    stiletto: skillParam_gen.skill[s++],
    slash: skillParam_gen.skill[s++],
    thunderclap: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    initial: skillParam_gen.burst[b++],
    slash: skillParam_gen.burst[b++],
    final: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
  },
  passive2: {
    critInc_: skillParam_gen.passive2[p2++][0],
    enerRechInc_: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
  },
  constellation4: {
    duration: skillParam_gen.constellation4[0],
    atkInc: skillParam_gen.constellation4[1],
  },
  constellation6: {
    electroInc: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
  },
} as const

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    stiletto: dmgNode('atk', dm.skill.stiletto, 'skill'),
    slash: dmgNode('atk', dm.skill.slash, 'skill'),
    thunderclap: dmgNode('atk', dm.skill.thunderclap, 'skill'),
  },
  burst: {
    initial: dmgNode('atk', dm.burst.initial, 'burst'),
    slash: dmgNode('atk', dm.burst.slash, 'burst'),
    final: dmgNode('atk', dm.burst.final, 'burst'),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      // (Elemental Skill DMG: gcsim's AttackTagElementalArtHold)
      customDmgNode(prod(input.total.atk, dm.constellation1.dmg), 'skill', {
        hit: { ele: constant(elementKey) },
      })
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const [condAfterRecastPath, condAfterRecast] = cond(key, 'afterRecast')
export const afterRecastInfusion = greaterEqStr(
  input.asc,
  1,
  equalStr('afterRecast', condAfterRecast, elementKey)
)

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurstCritRate_ = greaterEq(
  input.asc,
  4,
  equal('afterBurst', condAfterBurst, percent(dm.passive2.critInc_))
)
export const afterBurstEnerRech_ = { ...afterBurstCritRate_ }

export const [condAfterReactPath, condAfterReact] = cond(key, 'afterReact')
export const afterReactAtk_ = greaterEq(
  input.constellation,
  4,
  equal('afterReact', condAfterReact, percent(dm.constellation4.atkInc))
)

export const [condC6StackPath, condC6Stack] = cond(key, 'c6Stack')
export const c6Electro_dmg_ = greaterEq(
  input.constellation,
  6,
  prod(
    lookup(
      condC6Stack,
      objKeyMap(range(1, 4), (i) => constant(i)),
      constant(0)
    ),
    dm.constellation6.electroInc
  )
)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  infusion: {
    overridableSelf: afterRecastInfusion,
  },
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    critRate_: afterBurstCritRate_,
    enerRech_: afterBurstEnerRech_,
    atk_: afterReactAtk_,
    electro_dmg_: c6Electro_dmg_,
  },
})
infoMut(dmgFormulas.burst.slash, { multi: 8 })
