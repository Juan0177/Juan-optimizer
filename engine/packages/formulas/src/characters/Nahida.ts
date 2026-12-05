import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  lookup,
  max,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Nahida' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 4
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
    pressDmg: skillParam_gen.skill[s++],
    holdDmg: skillParam_gen.skill[s++],
    karmaAtkDmg: skillParam_gen.skill[s++],
    karmaEleMasDmg: skillParam_gen.skill[s++],
    triggerInterval: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    pressCd: skillParam_gen.skill[s++][0],
    holdCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg_1: skillParam_gen.burst[b++],
    dmg_2: skillParam_gen.burst[b++],
    intervalDec_1: skillParam_gen.burst[b++],
    intervalDec_2: skillParam_gen.burst[b++],
    durationInc1: skillParam_gen.burst[b++],
    durationInc2: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    eleMas_: skillParam_gen.passive1[0][0],
    maxEleMas: skillParam_gen.passive1[1][0],
  },
  passive2: {
    eleMas_min: skillParam_gen.passive2[0][0],
    eleMas_maxCounted: skillParam_gen.passive2[1][0],
    eleMas_dmg_: skillParam_gen.passive2[2][0],
    eleMas_critRate_: skillParam_gen.passive2[3][0],
  },
  constellation2: {
    critRate_: skillParam_gen.constellation2[0],
    critDMG_: 1,
    defDec_: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
    lunarbloom_critRate_: skillParam_gen.constellation2[3],
    lunarbloom_critDMG_: skillParam_gen.constellation2[4],
  },
  constellation4: {
    eleMas: [...skillParam_gen.constellation4],
  },
  constellation6: {
    atkDmg: skillParam_gen.constellation6[0],
    eleMasDmg: skillParam_gen.constellation6[1],
    cd: skillParam_gen.constellation6[2],
    duration: skillParam_gen.constellation6[3],
    triggers: skillParam_gen.constellation6[4],
  },
} as const

export const [condPartyInBurstPath, condPartyInBurst] = cond(
  key,
  'partyInBurst'
)

export const pyroLevel = sum(tally.pyro, greaterEq(input.constellation, 1, 1))
export const burst_karma_dmg_ = equal(
  condPartyInBurst,
  'on',
  greaterEq(
    pyroLevel,
    1,
    compareEq(
      pyroLevel,
      1,
      subscript(input.total.burstIndex, dm.burst.dmg_1),
      subscript(input.total.burstIndex, dm.burst.dmg_2)
    )
  ),
  { unit: '%' }
)

export const [condA1ActiveInBurstPath, condA1ActiveInBurst] = cond(
  key,
  'condA1ActiveInBurst'
)
const a1_eleMas = min(
  prod(percent(dm.passive1.eleMas_), tally.maxEleMas),
  dm.passive1.maxEleMas
)
export const a1InBurst_eleMasDisp = greaterEq(
  input.asc,
  1,
  equal(
    condA1ActiveInBurst,
    'on',
    greaterEq(
      sum(
        // Either party is in burst, or this is a teammate
        equal(condPartyInBurst, 'on', 1),
        unequal(input.activeCharKey, key, 1)
      ),
      1,
      a1_eleMas
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
/** A1's EM, its conditions aside: what the rotation simulator snapshots when the Shrine goes up */
const a1OptNode = greaterEq(input.asc, 1, a1_eleMas, {
  path: 'eleMas',
  isTeamBuff: true,
})
const a1InBurst_eleMas = equal(
  input.activeCharKey,
  target.charKey,
  a1InBurst_eleMasDisp
)

const a4Karma_dmg_ = infoMut(
  greaterEq(
    input.asc,
    4,
    min(
      prod(
        percent(dm.passive2.eleMas_dmg_),
        max(sum(input.total.eleMas, -dm.passive2.eleMas_min), 0)
      ),
      percent(dm.passive2.eleMas_dmg_ * dm.passive2.eleMas_maxCounted)
    )
  ),
  { unit: '%' }
)
const a4Karma_critRate_ = infoMut(
  greaterEq(
    input.asc,
    4,
    min(
      prod(
        percent(dm.passive2.eleMas_critRate_),
        max(sum(input.total.eleMas, -dm.passive2.eleMas_min), 0)
      ),
      percent(dm.passive2.eleMas_critRate_ * dm.passive2.eleMas_maxCounted)
    )
  ),
  { unit: '%' }
)

const triKarmaAddl = {
  premod: {
    skill_dmg_: sum(a4Karma_dmg_, burst_karma_dmg_),
    skill_critRate_: a4Karma_critRate_,
  },
}

export const [condC2BloomPath, condC2Bloom] = cond(key, 'c2Bloom')
export const c2Burning_critRate_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Bloom, 'on', percent(dm.constellation2.critRate_))
)
export const c2Bloom_critRate_ = { ...c2Burning_critRate_ }
export const c2Hyperbloom_critRate_ = { ...c2Burning_critRate_ }
export const c2Burgeon_critRate_ = { ...c2Burning_critRate_ }
export const c2Burning_critDMG_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Bloom, 'on', percent(dm.constellation2.critDMG_))
)
const bloomRelatedCdNonstackWrite = greaterEqStr(
  input.constellation,
  2,
  equalStr(condC2Bloom, 'on', key)
)
export const [c2Bloom_critDMG_, c2Bloom_critDMG_inactive] = nonStackBuff(
  'bloomcd',
  'bloom_critDMG_',
  percent(dm.constellation2.critDMG_)
)
export const [c2Hyperbloom_critDMG_, c2Hyperbloom_critDMG_inactive] =
  nonStackBuff(
    'bloomcd',
    'hyperbloom_critDMG_',
    percent(dm.constellation2.critDMG_)
  )
export const [c2Burgeon_critDMG_, c2Burgeon_critDMG_inactive] = nonStackBuff(
  'bloomcd',
  'burgeon_critDMG_',
  percent(dm.constellation2.critDMG_)
)
export const c2Lunarbloom_critRate_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Bloom, 'on', percent(dm.constellation2.lunarbloom_critRate_))
)
export const c2Lunarbloom_critDMG_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Bloom, 'on', percent(dm.constellation2.lunarbloom_critDMG_))
)

export const [condC2QSAPath, condC2QSA] = cond(key, 'c2QSA')
export const c2qsa_DefRed_ = greaterEq(
  input.constellation,
  2,
  equal(condC2QSA, 'on', percent(dm.constellation2.defDec_))
)

export const [condC4CountPath, condC4Count] = cond(key, 'c4Count')
export const c4CountArr = range(1, 4)
export const c4_eleMas = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4Count,
    Object.fromEntries(
      c4CountArr.map((count) => [
        count,
        subscript(constant(count - 1), [...dm.constellation4.eleMas]),
      ])
    ),
    naught
  )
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
    pressDmg: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    holdDmg: dmgNode('atk', dm.skill.holdDmg, 'skill'),
    karmaDmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.karmaAtkDmg, dm.skill.karmaEleMasDmg],
      'skill',
      triKarmaAddl
    ),
  },
  passive1: {
    a1OptNode,
  },
  passive2: {
    a4Karma_dmg_,
    a4Karma_critRate_,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        sum(
          prod(percent(dm.constellation6.atkDmg), input.total.atk),
          prod(percent(dm.constellation6.eleMasDmg), input.total.eleMas)
        ),
        'skill',
        triKarmaAddl
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    eleMas: c4_eleMas,
  },
  teamBuff: {
    premod: {
      burning_critRate_: c2Burning_critRate_,
      bloom_critRate_: c2Bloom_critRate_,
      hyperbloom_critRate_: c2Hyperbloom_critRate_,
      burgeon_critRate_: c2Burgeon_critRate_,
      bloom_critDMG_: c2Bloom_critDMG_,
      hyperbloom_critDMG_: c2Hyperbloom_critDMG_,
      burgeon_critDMG_: c2Burgeon_critDMG_,
      burning_critDMG_: c2Burning_critDMG_,
      lunarbloom_critRate_: c2Lunarbloom_critRate_,
      lunarbloom_critDMG_: c2Lunarbloom_critDMG_,
      enemyDefRed_: c2qsa_DefRed_,
    },
    total: {
      eleMas: a1InBurst_eleMas,
    },
    nonStacking: {
      bloomcd: bloomRelatedCdNonstackWrite,
    },
  },
})
