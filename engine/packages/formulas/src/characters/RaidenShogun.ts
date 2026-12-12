import { objKeyMap } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  one,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { charNames, st } from '../names'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'RaidenShogun' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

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
    dmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    coorDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    burstDmg_bonus: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    resolveBonus1: skillParam_gen.burst[b++],
    resolveBonus2: skillParam_gen.burst[b++],
    resolveGained: skillParam_gen.burst[b++],
    hit1: skillParam_gen.burst[b++],
    hit2: skillParam_gen.burst[b++],
    hit3: skillParam_gen.burst[b++],
    hit41: skillParam_gen.burst[b++],
    hit42: skillParam_gen.burst[b++],
    hit5: skillParam_gen.burst[b++],
    charged1: skillParam_gen.burst[b++],
    charged2: skillParam_gen.burst[b++],
    stam: skillParam_gen.burst[b++][0],
    plunge: skillParam_gen.burst[b++],
    plungeLow: skillParam_gen.burst[b++],
    plungeHigh: skillParam_gen.burst[b++],
    enerGen: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    er: skillParam_gen.passive2[p2++][0],
    energyGen: skillParam_gen.passive2[p2++][0],
    electroDmg_bonus: skillParam_gen.passive2[p2++][0],
  },
  constellation2: {
    def_ignore: skillParam_gen.constellation2[0],
  },
  constellation4: {
    atk_bonus: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
} as const

export const [condSkillEyePath, condSkillEye] = cond(key, 'skillEye')
export const skillEye_ = equal(
  'skillEye',
  condSkillEye,
  prod(
    infoMut(constant(dm.burst.enerCost), { name: st('energy') }),
    subscript(input.total.skillIndex, dm.skill.burstDmg_bonus, {
      fixed: 2,
      unit: '%',
    })
  )
)
export const [condInBurstPath, condInBurst] = cond(key, 'InBurst')
export const defIgn_ = greaterEq(
  input.constellation,
  2,
  equal(condInBurst, 'on', dm.constellation2.def_ignore)
)

function skillDmg(atkType: number[]) {
  // if Raiden is above or equal to C2, then account for DEF Ignore else not
  return dmgNode('atk', atkType, 'skill')
}

export const energyCosts = [40, 50, 60, 70, 80, 90]
export const [condSkillEyeTeamPath, condSkillEyeTeam] = cond(
  key,
  'skillEyeTeam'
)
export const skillEyeTeamBurstDmgIncDisp = infoMut(
  prod(
    lookup(
      condSkillEyeTeam,
      objKeyMap(energyCosts, (i) =>
        infoMut(constant(i), { name: st('energy') })
      ),
      0
    ),
    subscript(input.total.skillIndex, dm.skill.burstDmg_bonus, {
      fixed: 2,
      unit: '%',
    })
  ),
  { path: 'burst_dmg_', isTeamBuff: true }
)
const skillEyeTeamBurstDmgInc = unequal(
  key,
  target.charKey,
  skillEyeTeamBurstDmgIncDisp
)
export const [condResolveStackPath, condResolveStack] = cond(
  key,
  'burstResolve'
)

const resolveStackNode = infoMut(
  lookup(
    condResolveStack,
    // (to a tenth: the game keeps fractional stacks, 0.19 a teammate's Energy)
    Object.fromEntries(
      Array.from({ length: 601 }, (_, i) => [i / 10, constant(i / 10)])
    ),
    0
  ),
  { name: ct.ch('burst.resolves') }
)
export const resolveInitialBonus_ = prod(
  infoMut(subscript(input.total.burstIndex, dm.burst.resolveBonus1), {
    name: ct.ch('burst.resolveInitial_'),
    unit: '%',
  }),
  resolveStackNode
)
export const resolveInfusedBonus_ = prod(
  infoMut(subscript(input.total.burstIndex, dm.burst.resolveBonus2), {
    name: ct.ch('burst.resolveInfused_'),
    unit: '%',
  }),
  resolveStackNode
)
function burstResolve(mvArr: number[], initial = false) {
  const resolveBonus = initial ? resolveInitialBonus_ : resolveInfusedBonus_

  return customDmgNode(
    prod(
      sum(
        subscript(input.total.burstIndex, mvArr, { unit: '%' }),
        resolveBonus
      ),
      input.total.atk
    ),
    'burst',
    {
      hit: {
        ele: constant('electro'),
      },
    }
  )
}

const a4EnergyRestore_ = infoMut(
  greaterEq(
    input.asc,
    4,
    prod(
      sum(input.total.enerRech_, percent(-dm.passive2.er)),
      percent(dm.passive2.energyGen),
      100
    )
  ),
  {
    name: ct.ch('a4.enerRest'),
    unit: '%',
  }
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const c4AtkBonusDisp = greaterEq(
  input.constellation,
  4,
  equal('c4', condC4, dm.constellation4.atk_bonus, {
    path: 'atk_',
    isTeamBuff: true,
  })
)
// C4: all party members excluding the Raiden Shogun
const c4AtkBonus_ = unequal(key, target.charKey, c4AtkBonusDisp, {
  path: 'atk_',
  isTeamBuff: true,
})

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: skillDmg(dm.skill.skillDmg),
    coorDmg: skillDmg(dm.skill.coorDmg),
    skillEye_,
  },
  burst: {
    dmg: burstResolve(dm.burst.dmg, true),
    hit1: burstResolve(dm.burst.hit1),
    hit2: burstResolve(dm.burst.hit2),
    hit3: burstResolve(dm.burst.hit3),
    hit41: burstResolve(dm.burst.hit41),
    hit42: burstResolve(dm.burst.hit42),
    hit5: burstResolve(dm.burst.hit5),
    charged1: burstResolve(dm.burst.charged1),
    charged2: burstResolve(dm.burst.charged2),
    plunge: burstResolve(dm.burst.plunge),
    plungeLow: burstResolve(dm.burst.plungeLow),
    plungeHigh: burstResolve(dm.burst.plungeHigh),
    energyGen: prod(
      subscript(input.total.burstIndex, dm.burst.enerGen),
      sum(one, a4EnergyRestore_)
    ),
  },
  passive2: {
    passive2ElecDmgBonus: greaterEq(
      input.asc,
      4,
      prod(
        sum(input.premod.enerRech_, percent(-dm.passive2.er)),
        percent(dm.passive2.electroDmg_bonus),
        100
      )
    ),
    energyRestore: a4EnergyRestore_,
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    burst_dmg_: skillEye_,
    electro_dmg_: dmgFormulas.passive2.passive2ElecDmgBonus,
    enemyDefIgn_: defIgn_,
  },
  teamBuff: {
    premod: {
      atk_: c4AtkBonus_,
      burst_dmg_: skillEyeTeamBurstDmgInc,
    },
  },
})
