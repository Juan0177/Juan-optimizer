import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  percent,
  prod,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, condReadNode } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'KaedeharaKazuha' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 3.1
      skillParam_gen.auto[a++], // 3.2
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5x3
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    hold: skillParam_gen.skill[s++],
    cdHold: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    dot: skillParam_gen.burst[b++],
    add: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    absorbAdd: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    elemas_dmg_: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation2: {
    elemas: skillParam_gen.constellation2[0],
  },
  constellation6: {
    auto_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
  },
} as const

export const [condBurstAbsorptionPath, condBurstAbsorption] = cond(
  key,
  'burstAbsorption'
)

export const [condSkillAbsorptionPath, condSkillAbsorption] = cond(
  key,
  'skillAbsorption'
)

export const condSwirlPaths = Object.fromEntries(
  absorbableEle.map((e) => [e, [key, `swirl${e}`]])
)
export const condSwirls = Object.fromEntries(
  absorbableEle.map((e) => [e, condReadNode(condSwirlPaths[e])])
)
export const asc4 = Object.fromEntries(
  absorbableEle.map((ele) => [
    `${ele}_dmg_`,
    greaterEq(
      input.asc,
      4,
      equal(
        ele,
        condSwirls[ele],
        // Use premod since this is a percentage-based effect
        prod(
          percent(dm.passive2.elemas_dmg_, { fixed: 2 }),
          input.premod.eleMas
        )
      )
    ),
  ])
)

// 2 C2 conds for the 2 parts of his C2
export const [condC2Path, condC2] = cond(key, 'c2')
export const c2EleMas = greaterEq(
  input.constellation,
  2,
  equal('c2', condC2, dm.constellation2.elemas)
)

export const [condC2PPath, condC2P] = cond(key, 'c2p')
export const c2PEleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal('c2p', condC2P, dm.constellation2.elemas)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c2PEleMas = equal(
  input.activeCharKey,
  target.charKey, // Apply to active character
  unequal(target.charKey, key, c2PEleMasDisp) // But not to Kazuha
)

export const [condC6Path, condC6] = cond(key, 'c6')
export const c6infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr('c6', condC6, 'anemo')
)
const c6Dmg_ = greaterEq(
  input.constellation,
  6,
  // Not sure if this should be premod or total. I am guessing premod
  equal(
    'c6',
    condC6,
    prod(percent(dm.constellation6.auto_), input.premod.eleMas)
  )
)
// Share `match` and `prod` between the three nodes
export const c6NormDmg_ = { ...c6Dmg_ }
export const c6ChargedDmg_ = { ...c6Dmg_ }
export const c6PlungingDmg_ = { ...c6Dmg_ }

export const passive = percent(0.2)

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
    press: dmgNode('atk', dm.skill.press, 'skill'),
    hold: dmgNode('atk', dm.skill.hold, 'skill'),
    pdmg: dmgNode('atk', dm.plunging.dmg, 'plunging_collision', {
      hit: { ele: constant('anemo') },
    }),
    plow: dmgNode('atk', dm.plunging.low, 'plunging_impact', {
      hit: { ele: constant('anemo') },
    }),
    phigh: dmgNode('atk', dm.plunging.high, 'plunging_impact', {
      hit: { ele: constant('anemo') },
    }),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    dot: dmgNode('atk', dm.burst.dot, 'burst'),
    absorb: unequal(
      condBurstAbsorption,
      undefined,
      dmgNode('atk', dm.burst.add, 'burst', {
        hit: { ele: condBurstAbsorption },
      })
    ),
  },
  passive1: {
    absorb: greaterEq(
      input.asc,
      1,
      unequal(
        condSkillAbsorption,
        undefined,
        customDmgNode(
          prod(input.total.atk, dm.passive1.absorbAdd),
          'plunging_impact',
          {
            hit: { ele: condSkillAbsorption },
          }
        )
      )
    ),
  },
  passive2: asc4,
  constellation6: {
    normal_dmg_: c6NormDmg_,
    charged_dmg_: c6ChargedDmg_,
    plunging_dmg_: c6PlungingDmg_,
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      staminaSprintDec_: passive,
      eleMas: c2PEleMas,
    },
    total: {
      // Should be in total, since other character abilities should not scale off this
      // if those abilities are percentage-based (e.g. XQ skill dmg red.)
      ...asc4,
    },
  },
  infusion: {
    overridableSelf: c6infusion,
  },
  total: {
    normal_dmg_: c6NormDmg_,
    charged_dmg_: c6ChargedDmg_,
    plunging_dmg_: c6PlungingDmg_,
  },
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    eleMas: c2EleMas,
  },
})
