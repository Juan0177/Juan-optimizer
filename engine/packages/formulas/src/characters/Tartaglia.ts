import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  greaterEq,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Tartaglia' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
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
  riptide: {
    flashDmg: skillParam_gen.auto[a++],
    burstDmg: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  riptideDuration: skillParam_gen.auto[a++][0],
  skill: {
    stanceDmg: skillParam_gen.skill[s++],
    normal1: skillParam_gen.skill[s++],
    normal2: skillParam_gen.skill[s++],
    normal3: skillParam_gen.skill[s++],
    normal4: skillParam_gen.skill[s++],
    normal5: skillParam_gen.skill[s++],
    normal61: skillParam_gen.skill[s++], // 6.1
    normal62: skillParam_gen.skill[s++], // 6.2
    charged1: skillParam_gen.skill[s++],
    charged2: skillParam_gen.skill[s++],
    riptideSlash: skillParam_gen.skill[s++],
    chargedStamina: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    preemptiveCd1: skillParam_gen.skill[s++][0],
    preemptiveCd2: skillParam_gen.skill[s++][0],
    maxCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    meleeDmg: skillParam_gen.burst[b++],
    riptideBlastDmg: skillParam_gen.burst[b++],
    rangedDmg: skillParam_gen.burst[b++],
    enerReturned: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    durationExt: skillParam_gen.passive1[p1++][0],
  },
  passive: {
    auto_boost: 1,
  },
  constellation1: {
    cdRed: 0.2,
  },
} as const

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('hydro') },
    }),
    flashDmg: dmgNode('atk', dm.riptide.flashDmg, 'normal', {
      hit: { ele: constant('hydro') },
    }),
    burstDmg: dmgNode('atk', dm.riptide.burstDmg, 'normal', {
      hit: { ele: constant('hydro') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    stanceDmg: dmgNode('atk', dm.skill.stanceDmg, 'skill'),
    normal1: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal1, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal2: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal2, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal3: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal3, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal4: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal4, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal5: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal5, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal61: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal61, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    normal62: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.normal62, { unit: '%' }),
        input.total.atk
      ),
      'normal',
      { hit: { ele: constant('hydro') } }
    ),
    charged1: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.charged1, { unit: '%' }),
        input.total.atk
      ),
      'charged',
      { hit: { ele: constant('hydro') } }
    ),
    charged2: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.charged2, { unit: '%' }),
        input.total.atk
      ),
      'charged',
      { hit: { ele: constant('hydro') } }
    ),
    riptideSlash: dmgNode('atk', dm.skill.riptideSlash, 'skill'),
  },
  burst: {
    meleeDmg: dmgNode('atk', dm.burst.meleeDmg, 'burst'),
    rangedDmg: dmgNode('atk', dm.burst.rangedDmg, 'burst'),
    riptideBlastDmg: dmgNode('atk', dm.burst.riptideBlastDmg, 'burst'),
  },
}

export const nodePassive = constant(1)

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
  },
  teamBuff: {
    premod: {
      autoBoost: nodePassive,
    },
  },
})
infoMut(dmgFormulas.charged.flashDmg, { multi: 3 })
