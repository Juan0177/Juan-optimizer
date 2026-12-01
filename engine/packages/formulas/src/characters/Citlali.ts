import {
  objKeyMap,
  objKeyValMap,
  objMap,
  range,
} from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Citlali' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    obsidianDmg: skillParam_gen.skill[s++],
    shieldMult: skillParam_gen.skill[s++],
    shieldBase: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    frostfallStormDmg: skillParam_gen.skill[s++],
    initialNs: skillParam_gen.skill[s++][0],
    nsConsumption: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    nsLimit: skillParam_gen.skill[s++][0],
  },
  burst: {
    iceStormDmg: skillParam_gen.burst[b++],
    skullDmg: skillParam_gen.burst[b++],
    iceStormNsGain: skillParam_gen.burst[b++][0],
    skullNsGain: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    nsGain: skillParam_gen.passive1[0][0],
    cd: skillParam_gen.passive1[1][0],
    pyroHydro_enemyRes_: skillParam_gen.passive1[2][0],
    duration: skillParam_gen.passive1[3][0],
  },
  passive2: {
    frostfallStorm_dmgInc: skillParam_gen.passive2[0][0],
    iceStorm_dmgInc: skillParam_gen.passive2[1][0],
    nsGain: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    dmgInc: skillParam_gen.constellation1[0],
    triggerQuota: skillParam_gen.constellation1[1],
    addlTrigger: skillParam_gen.constellation1[2],
    cd: skillParam_gen.constellation1[3],
    phlogDec: skillParam_gen.constellation1[4],
  },
  constellation2: {
    selfEleMas: skillParam_gen.constellation2[0],
    teamEleMas: skillParam_gen.constellation2[1],
    shieldMultMaybe: skillParam_gen.constellation2[2],
    pyroHydro_enemyRes_: skillParam_gen.constellation2[3],
    duration: skillParam_gen.constellation2[4],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
    nsGain: skillParam_gen.constellation4[1],
    energyRestore: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[3],
  },
  constellation6: {
    pyro_dmg_: skillParam_gen.constellation6[0],
    hydro_dmg_: skillParam_gen.constellation6[1],
    all_dmg_: skillParam_gen.constellation6[2],
    maxStacks: skillParam_gen.constellation6[3],
  },
} as const

const skillShield = shieldNodeTalent(
  'eleMas',
  dm.skill.shieldMult,
  dm.skill.shieldBase,
  'skill'
)

export const [condA1NsFreezeMeltPath, condA1NsFreezeMelt] = cond(
  key,
  'a1NsFreezeMelt'
)
export const a1NsFreezeMelt_pyro_enemyRes_ = greaterEq(
  input.asc,
  1,
  equal(condA1NsFreezeMelt, 'on', -dm.passive1.pyroHydro_enemyRes_),
  {
    path: 'pyro_enemyRes_',
    isTeamBuff: true,
  }
)
export const a1NsFreezeMelt_hydro_enemyRes_ = greaterEq(
  input.asc,
  1,
  equal(condA1NsFreezeMelt, 'on', -dm.passive1.pyroHydro_enemyRes_),
  {
    path: 'hydro_enemyRes_',
    isTeamBuff: true,
  }
)

export const a4FrostfallStorm_dmgInc = greaterEq(
  input.asc,
  4,
  prod(input.total.eleMas, percent(dm.passive2.frostfallStorm_dmgInc))
)
export const a4IceStorm_dmgInc = greaterEq(
  input.asc,
  4,
  prod(input.total.eleMas, percent(dm.passive2.iceStorm_dmgInc))
)

export const [condC1BladeConsumePath, condC1BladeConsume] = cond(
  key,
  'c1BladeConsume'
)
export const c1BladeConsume_dmgInc_disp = objKeyValMap(
  ['normal', 'charged', 'plunging', 'skill', 'burst'],
  (key) => [
    `${key}_dmgInc`,
    greaterEq(
      input.constellation,
      1,
      equal(
        condC1BladeConsume,
        'on',
        prod(input.total.eleMas, percent(dm.constellation1.dmgInc))
      ),
      { path: `${key}_dmgInc`, isTeamBuff: true }
    ),
  ]
)
const c1BladeConsume_dmgInc = objMap(c1BladeConsume_dmgInc_disp, (node) =>
  unequal(target.charKey, key, equal(target.charKey, input.activeCharKey, node))
)

export const c2EleMas = greaterEq(
  input.constellation,
  2,
  dm.constellation2.selfEleMas
)
export const [condC2ShieldEleMasPath, condC2ShieldEleMas] = cond(
  key,
  'c2ShieldEleMas'
)
export const c2ShieldEleMas_disp = greaterEq(
  input.constellation,
  2,
  equal(condC2ShieldEleMas, 'on', dm.constellation2.teamEleMas),
  { path: 'eleMas', isTeamBuff: true }
)
const c2ShieldEleMas = unequal(
  target.charKey,
  key,
  equal(target.charKey, input.activeCharKey, c2ShieldEleMas_disp)
)

export const c2NsFreezeMelt_pyro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  greaterEq(
    input.asc,
    1,
    equal(condA1NsFreezeMelt, 'on', -dm.constellation2.pyroHydro_enemyRes_)
  ),
  { path: 'pyro_enemyRes_', isTeamBuff: true }
)
export const c2NsFreezeMelt_hydro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  greaterEq(
    input.asc,
    1,
    equal(condA1NsFreezeMelt, 'on', -dm.constellation2.pyroHydro_enemyRes_)
  ),
  { path: 'hydro_enemyRes_', isTeamBuff: true }
)

export const [condC6NsConsumedPath, condC6NsConsumed] = cond(
  key,
  'c6NsConsumed'
)
export const c6NsConsumedArr = range(
  dm.constellation6.maxStacks / 20,
  dm.constellation6.maxStacks,
  dm.constellation6.maxStacks / 20
)
const c6NsConsumed = lookup(
  condC6NsConsumed,
  objKeyMap(c6NsConsumedArr, (ns) => constant(ns)),
  naught
)
export const c6NsConsumed_pyro_dmg_ = greaterEq(
  input.constellation,
  6,
  prod(c6NsConsumed, dm.constellation6.pyro_dmg_)
)
export const c6NsConsumed_hydro_dmg_ = greaterEq(
  input.constellation,
  6,
  prod(c6NsConsumed, dm.constellation6.hydro_dmg_)
)
export const c6NsConsumed_all_dmg_ = greaterEq(
  input.constellation,
  6,
  prod(c6NsConsumed, dm.constellation6.all_dmg_)
)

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
    obsidianDmg: dmgNode('atk', dm.skill.obsidianDmg, 'skill'),
    frostfallStormDmg: dmgNode('atk', dm.skill.frostfallStormDmg, 'skill', {
      premod: { skill_dmgInc: a4FrostfallStorm_dmgInc },
    }),
    shield: skillShield,
    shieldCryo: shieldElement('cryo', skillShield),
  },
  burst: {
    iceStormDmg: dmgNode('atk', dm.burst.iceStormDmg, 'burst', {
      premod: { burst_dmgInc: a4IceStorm_dmgInc },
    }),
    skullDmg: dmgNode('atk', dm.burst.skullDmg, 'burst'),
  },
  constellation1: {
    ...c1BladeConsume_dmgInc_disp,
  },
  constellation4: {
    dmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(input.total.eleMas, percent(dm.constellation4.dmg)),
        'elemental',
        hitEle.cryo
      )
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    eleMas: c2EleMas,
    all_dmg_: c6NsConsumed_all_dmg_,
  },
  teamBuff: {
    premod: {
      hydro_enemyRes_: sum(
        a1NsFreezeMelt_hydro_enemyRes_,
        c2NsFreezeMelt_hydro_enemyRes_
      ),
      pyro_enemyRes_: sum(
        a1NsFreezeMelt_pyro_enemyRes_,
        c2NsFreezeMelt_pyro_enemyRes_
      ),
      ...c1BladeConsume_dmgInc,
      eleMas: c2ShieldEleMas,
      pyro_dmg_: c6NsConsumed_pyro_dmg_,
      hydro_dmg_: c6NsConsumed_hydro_dmg_,
    },
  },
})
