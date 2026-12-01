import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { stg } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'KujouSara' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    dmg: skillParam_gen.skill[s++],
    atkBonus: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    titanBreakerDmg: skillParam_gen.burst[b++],
    stormClusterDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    energyGen: skillParam_gen.passive2[p2++][0],
    er: skillParam_gen.passive2[p2++][0],
  },
  constellation2: {
    crowfeatherDmg: skillParam_gen.constellation2[0],
  },
  constellation6: {
    atkInc: skillParam_gen.constellation6[0],
  },
} as const

export const [condSkillTenguAmbushPath, condSkillTenguAmbush] = cond(
  key,
  'TenguJuuraiAmbush'
)
export const atkIncRatio = subscript(
  input.total.skillIndex,
  dm.skill.atkBonus.map((x) => x),
  { unit: '%' }
)
// The rotation simulator's timeline: the buff is on the member that was on the field when a Tengu
// Juurai took effect, for its 6 s (off the field too), as in game; otherwise the active character
const [, condTimeline] = cond(key, 'timeline')
const [, condTenguRecipient] = cond(key, 'tenguRecipient')
const tenguOnTarget = sum(
  equal(condTimeline, 'on', equal(condTenguRecipient, 'on', 1)),
  unequal(
    condTimeline,
    'on',
    equal(
      condSkillTenguAmbush,
      'TenguJuuraiAmbush',
      equal(input.activeCharKey, target.charKey, 1)
    )
  )
)
const skillTenguAmbush_ = equal(
  tenguOnTarget,
  1,
  prod(input.base.atk, atkIncRatio),
  { path: 'atk', isTeamBuff: true }
)

export const [condC6Path, condC6] = cond(key, 'c6')
// C6: only the characters whose ATK the Tengu Juurai increased
const c6ElectroCritDmg_ = greaterEq(
  input.constellation,
  6,
  equal(
    tenguOnTarget,
    1,
    sum(
      equal(condTimeline, 'on', percent(dm.constellation6.atkInc)),
      unequal(
        condTimeline,
        'on',
        equal('c6', condC6, percent(dm.constellation6.atkInc))
      )
    )
  )
)
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', {
      hit: { ele: constant('electro') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    skillTenguAmbush_,
  },
  burst: {
    titanbreaker: dmgNode('atk', dm.burst.titanBreakerDmg, 'burst'),
    stormcluster: dmgNode('atk', dm.burst.stormClusterDmg, 'burst'),
  },
  passive2: {
    energyRegen: infoMut(
      greaterEq(
        input.asc,
        4,
        prod(input.total.enerRech_, dm.passive2.energyGen)
      ),
      { name: stg('energyRegen'), fixed: 2 }
    ),
  },
  constellation2: {
    // 30% of the Ambush's multiplier (flat additions such as Aggravate are not scaled down)
    dmg: greaterEq(
      input.constellation,
      2,
      dmgNode(
        'atk',
        dm.skill.dmg.map((x) => x * dm.constellation2.crowfeatherDmg),
        'skill'
      )
    ),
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
      electro_critDMG_: c6ElectroCritDmg_,
    },
    total: {
      atk: skillTenguAmbush_,
    },
  },
})
