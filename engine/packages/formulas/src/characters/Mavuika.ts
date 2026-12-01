import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lessThan,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Mavuika' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2x2
      skillParam_gen.auto[a++], // 3x3
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    finalDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    radianceDmg: skillParam_gen.skill[s++],
    radianceInterval: skillParam_gen.skill[s++][0],
    normalHitArr: [
      skillParam_gen.skill[s++], // 1
      skillParam_gen.skill[s++], // 2
      skillParam_gen.skill[s++], // 3
      skillParam_gen.skill[s++], // 4
      skillParam_gen.skill[s++], // 5
    ],
    sprintDmg: skillParam_gen.skill[s++],
    chargedCyclicDmg: skillParam_gen.skill[s++],
    chargedFinalDmg: skillParam_gen.skill[s++],
    plungeDmg: skillParam_gen.skill[s++],
    nsPointLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    sunfell_dmgInc: skillParam_gen.burst[b++],
    flameNormal_dmgInc: skillParam_gen.burst[b++],
    flameCharged_dmgInc: skillParam_gen.burst[b++],
    nsToSpiritRatio: skillParam_gen.burst[b++][0],
    naToSpiritRatio: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    spiritLimit: skillParam_gen.burst[b++][0],
  },
  passive1: {
    atk_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    dmg_: skillParam_gen.passive2[0][0] * 20,
    duration: skillParam_gen.passive2[1][0],
    maxSpirit: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    extraNs: skillParam_gen.constellation1[0],
    extraSpiritGain_: skillParam_gen.constellation1[1],
    atk_: skillParam_gen.constellation1[2],
    duration: skillParam_gen.constellation1[3],
  },
  constellation2: {
    base_atk: skillParam_gen.constellation2[0],
    enemyDefRed_: skillParam_gen.constellation2[1],
    normal_dmgInc: skillParam_gen.constellation2[2],
    charged_dmgInc: skillParam_gen.constellation2[3],
    burst_dmgInc: skillParam_gen.constellation2[4],
  },
  constellation4: {
    all_dmg_: skillParam_gen.constellation4[0],
  },
  constellation6: {
    flamestriderDmg: skillParam_gen.constellation6[0],
    ringDmg: skillParam_gen.constellation6[1],
    ringInterval: skillParam_gen.constellation6[2],
    nsGain: skillParam_gen.constellation6[3],
    cd: skillParam_gen.constellation6[4],
  },
} as const

export const [condBurstSpiritPath, condBurstSpirit] = cond(key, 'burstSpirit')
export const burstSpiritArr = range(100, dm.burst.spiritLimit, 10)
const burstSpirit = lookup(
  condBurstSpirit,
  objKeyMap(burstSpiritArr, (spirit) => constant(spirit)),
  naught
)
export const sunfell_dmgInc = infoMut(
  prod(
    input.total.atk,
    subscript(input.total.burstIndex, dm.burst.sunfell_dmgInc, { unit: '%' }),
    burstSpirit
  ),
  { path: 'burst_dmgInc' }
)
export const flameNormal_dmgInc = infoMut(
  prod(
    input.total.atk,
    subscript(input.total.burstIndex, dm.burst.flameNormal_dmgInc, {
      unit: '%',
    }),
    burstSpirit
  ),
  { name: ct.ch('flameNormal_dmgInc') }
)
export const flameCharged_dmgInc = infoMut(
  prod(
    input.total.atk,
    subscript(input.total.burstIndex, dm.burst.flameCharged_dmgInc, {
      unit: '%',
    }),
    burstSpirit
  ),
  { name: ct.ch('flameCharged_dmgInc') }
)

export const [condA1NsBurstPath, condA1NsBurst] = cond(key, 'a1NsBurst')
export const a1NsBurst_atk_ = greaterEq(
  input.asc,
  1,
  equal(condA1NsBurst, 'on', dm.passive1.atk_),
  { path: 'atk_' }
)

export const [condA4TimeSinceBurstPath, condA4TimeSinceBurst] = cond(
  key,
  'a4TimeSinceBurst'
)
export const a4TimeSinceBurstArr = range(0, dm.passive2.duration - 1)
const a4TimeSinceBurst = lookup(
  condA4TimeSinceBurst,
  objKeyMap(a4TimeSinceBurstArr, (time) => constant(time)),
  naught
)
const [, condA4Spirit] = cond(key, 'a4Spirit')
const a4Spirit = lookup(
  condA4Spirit,
  objKeyMap(burstSpiritArr, (spirit) => constant(spirit)),
  burstSpirit
)
export const a4TimeSinceBurst_dmg_disp = greaterEq(
  input.asc,
  4,
  unequal(
    condA4TimeSinceBurst,
    undefined,
    prod(
      percent(dm.passive2.dmg_),
      a4Spirit,
      1 / dm.passive2.duration,
      sum(
        dm.passive2.duration,
        prod(-1, threshold(input.constellation, 4, 0, a4TimeSinceBurst))
      )
    )
  ),
  { path: 'all_dmg_', isTeamBuff: true }
)
const a4TimeSinceBurst_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  a4TimeSinceBurst_dmg_disp
)

export const [condC1GainSpiritPath, condC1GainSpirit] = cond(
  key,
  'c1GainSpirit'
)
export const c1GainSpirit_atk_ = greaterEq(
  input.constellation,
  1,
  equal(condC1GainSpirit, 'on', dm.constellation1.atk_),
  { path: 'atk_' }
)

export const [condC2RingFormPath, condC2RingForm] = cond(key, 'c2RingForm')
export const [condC2FlameFormPath, condC2FlameForm] = cond(key, 'c2FlameForm')
export const c2AnyForm_base_atk = greaterEq(
  input.constellation,
  2,
  greaterEq(
    sum(equal(condC2RingForm, 'on', 1), equal(condC2FlameForm, 'on', 1)),
    1,
    dm.constellation2.base_atk
  )
)
export const c2RingForm_enemyDefRed_ = greaterEq(
  input.constellation,
  2,
  equal(condC2RingForm, 'on', dm.constellation2.enemyDefRed_)
)
const antiC2RingForm_enemyDefRed_ = lessThan(
  input.constellation,
  6,
  prod(-1, c2RingForm_enemyDefRed_)
)

export const c2FlameForm_normal_dmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    condC2FlameForm,
    'on',
    prod(input.total.atk, percent(dm.constellation2.normal_dmgInc))
  )
)
export const c2FlameForm_charged_dmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    condC2FlameForm,
    'on',
    prod(input.total.atk, percent(dm.constellation2.charged_dmgInc))
  )
)
export const c2FlameForm_burst_dmgInc = greaterEq(
  input.constellation,
  2,
  equal(
    condC2FlameForm,
    'on',
    prod(input.total.atk, percent(dm.constellation2.burst_dmgInc))
  ),
  { path: 'burst_dmgInc' }
)

export const c4AfterBurst_dmg_disp = greaterEq(
  input.constellation,
  4,
  greaterEq(
    input.asc,
    4,
    unequal(condA4TimeSinceBurst, undefined, dm.constellation4.all_dmg_)
  ),
  { path: 'all_dmg_', isTeamBuff: true }
)
const c4AfterBurst_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c4AfterBurst_dmg_disp
)

const flameNormalAddl = {
  ...hitEle.pyro,
  premod: {
    normal_dmgInc: sum(flameNormal_dmgInc, c2FlameForm_normal_dmgInc),
    enemyDefRed_: antiC2RingForm_enemyDefRed_,
  },
}
const flameChargedAddl = {
  ...hitEle.pyro,
  premod: {
    charged_dmgInc: sum(flameCharged_dmgInc, c2FlameForm_charged_dmgInc),
    enemyDefRed_: antiC2RingForm_enemyDefRed_,
  },
}
export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    radianceDmg: dmgNode('atk', dm.skill.radianceDmg, 'skill'),
    normal1Dmg: dmgNode(
      'atk',
      dm.skill.normalHitArr[0],
      'normal',
      flameNormalAddl,
      undefined,
      'skill'
    ),
    normal2Dmg: dmgNode(
      'atk',
      dm.skill.normalHitArr[1],
      'normal',
      flameNormalAddl,
      undefined,
      'skill'
    ),
    normal3Dmg: dmgNode(
      'atk',
      dm.skill.normalHitArr[2],
      'normal',
      flameNormalAddl,
      undefined,
      'skill'
    ),
    normal4Dmg: dmgNode(
      'atk',
      dm.skill.normalHitArr[3],
      'normal',
      flameNormalAddl,
      undefined,
      'skill'
    ),
    normal5Dmg: dmgNode(
      'atk',
      dm.skill.normalHitArr[4],
      'normal',
      flameNormalAddl,
      undefined,
      'skill'
    ),
    sprintDmg: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.sprintDmg, { unit: '%' }),
        input.total.atk
      ),
      'elemental',
      {
        hit: { ele: constant('pyro') },
        premod: { enemyDefRed_: antiC2RingForm_enemyDefRed_ },
      }
    ),
    chargedCyclicDmg: dmgNode(
      'atk',
      dm.skill.chargedCyclicDmg,
      'charged',
      flameChargedAddl,
      undefined,
      'skill'
    ),
    chargedFinalDmg: dmgNode(
      'atk',
      dm.skill.chargedFinalDmg,
      'charged',
      flameChargedAddl,
      undefined,
      'skill'
    ),
    plungeDmg: dmgNode(
      'atk',
      dm.skill.plungeDmg,
      'plunging_impact',
      {
        premod: { enemyDefRed_: antiC2RingForm_enemyDefRed_ },
        ...hitEle.pyro,
      },
      undefined,
      'skill'
    ),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst', {
      premod: { enemyDefRed_: antiC2RingForm_enemyDefRed_ },
    }),
    sunfell_dmgInc,
    flameNormal_dmgInc,
    flameCharged_dmgInc,
  },
  constellation2: {
    c2FlameForm_normal_dmgInc,
    c2FlameForm_charged_dmgInc,
    c2FlameForm_burst_dmgInc,
  },
  constellation6: {
    flamestriderDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation6.flamestriderDmg)),
        'skill'
      )
    ),
    ringDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation6.ringDmg)),
        'skill'
      )
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    burst_dmgInc: sum(sunfell_dmgInc, c2FlameForm_burst_dmgInc),
    atk_: sum(a1NsBurst_atk_, c1GainSpirit_atk_),
  },
  base: {
    atk: c2AnyForm_base_atk,
  },
  teamBuff: {
    premod: {
      all_dmg_: sum(a4TimeSinceBurst_dmg_, c4AfterBurst_dmg_),
      enemyDefRed_: c2RingForm_enemyDefRed_,
    },
  },
})
