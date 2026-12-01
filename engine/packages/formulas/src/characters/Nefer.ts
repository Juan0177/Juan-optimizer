import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  lunarDmgNode,
  min,
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
  tally,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Nefer' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    chargingStam: skillParam_gen.auto[a++][0],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmgAtk: skillParam_gen.skill[s++],
    skillDmgEleMas: skillParam_gen.skill[s++],
    usages: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    nefer1Atk: skillParam_gen.skill[s++],
    nefer1EleMas: skillParam_gen.skill[s++],
    nefer2Atk: skillParam_gen.skill[s++],
    nefer2EleMas: skillParam_gen.skill[s++],
    shade1: skillParam_gen.skill[s++],
    shade2: skillParam_gen.skill[s++],
    shade3: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    hit1Atk: skillParam_gen.burst[b++],
    hit1EleMas: skillParam_gen.burst[b++],
    hit2Atk: skillParam_gen.burst[b++],
    hit2EleMas: skillParam_gen.burst[b++],
    dmgPerStack: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    maxVeilStacks: skillParam_gen.passive1[0][0],
    veilDuration: skillParam_gen.passive1[1][0],
    maxVeilEleMas: skillParam_gen.passive1[2][0],
    eleMasDuration: skillParam_gen.passive1[3][0],
    conversionDuration: skillParam_gen.passive1[4][0],
    phantasmVeilMult_: skillParam_gen.passive1[5][0],
  },
  passive2: {},
  passive3: {
    base_lunarBloom_dmg_: skillParam_gen.passive3![0][0],
    maxBase_lunarBloom_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    lunarbloom_dmgInc: skillParam_gen.constellation1[0],
  },
  constellation2: {
    stackGain: skillParam_gen.constellation2[0],
    durationInc: skillParam_gen.constellation2[1],
    newEleMas: skillParam_gen.constellation2[2],
  },
  constellation4: {
    verdantDewGainSpeed: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    dendro_enemyRes_: -skillParam_gen.constellation4[2],
  },
  constellation6: {
    nefer2Dmg: skillParam_gen.constellation6[0],
    dmg2: skillParam_gen.constellation6[1],
    lunarbloom_specialDmg_: skillParam_gen.constellation6[2],
  },
} as const

export const hasVeilSource = greaterEq(
  sum(greaterEq(tally.moonsign, 2, 1), greaterEq(input.constellation, 2, 1)),
  1,
  1
)

const burstVeilsAbsorbedArr = range(1, 5)
export const [condBurstVeilsAbsorbedPath, condBurstVeilsAbsorbed] = cond(
  key,
  'burstVeilsAbsorbed'
)
export const burstVeilsAbsorbed_burst_dmg_ = greaterEq(
  input.asc,
  1,
  greaterEq(
    hasVeilSource,
    1,
    lookup(
      condBurstVeilsAbsorbed,
      objKeyMap(burstVeilsAbsorbedArr, (veils) => {
        const dmg_bonus_ = prod(
          veils,
          subscript(input.total.burstIndex, dm.burst.dmgPerStack, { unit: '%' })
        )
        if (veils < 4) {
          return dmg_bonus_
        } else {
          return greaterEq(input.constellation, 2, dmg_bonus_)
        }
      }),
      naught
    )
  )
)

const a1VeilStacksArr = range(1, 5)
export const [condA1VeilStacksPath, condA1VeilStacks] = cond(
  key,
  'a1VeilStacks'
)
export const a1VeilStacks_pp_mult_ = sum(
  one,
  greaterEq(
    input.asc,
    1,
    greaterEq(
      hasVeilSource,
      1,
      lookup(
        condA1VeilStacks,
        objKeyMap(a1VeilStacksArr, (veils) => {
          const mult_ = prod(veils, percent(dm.passive1.phantasmVeilMult_))
          if (veils < 4) {
            return mult_
          } else {
            return greaterEq(input.constellation, 2, mult_)
          }
        }),
        naught
      )
    )
  )
)

export const [condA1MaxVeilEmPath, condA1MaxVeilEm] = cond(key, 'a1MaxVeilEm')
export const a1MaxVeilEm_eleMas = greaterEq(
  input.asc,
  1,
  greaterEq(
    tally.moonsign,
    2,
    equal(
      condA1MaxVeilEm,
      'on',
      threshold(
        input.constellation,
        2,
        dm.constellation2.newEleMas,
        dm.passive1.maxVeilEleMas
      )
    )
  )
)

export const a0_lunarbloom_baseDmg_ = min(
  prod(percent(dm.passive3.base_lunarBloom_dmg_), input.total.eleMas),
  percent(dm.passive3.maxBase_lunarBloom_dmg_)
)

export const c1_ppLunarbloom_addlMv = greaterEq(
  input.constellation,
  1,
  percent(dm.constellation1.lunarbloom_dmgInc)
)

export const [condC4ShadowDancePath, condC4ShadowDance] = cond(
  key,
  'c4ShadowDance'
)
export const c4ShadowDance_dendro_enemyRes_ = greaterEq(
  input.constellation,
  4,
  equal(condC4ShadowDance, 'on', dm.constellation4.dendro_enemyRes_)
)

export const c6Gleam_lunarbloom_specialDmg_ = greaterEq(
  input.constellation,
  6,
  greaterEq(tally.moonsign, 2, dm.constellation6.lunarbloom_specialDmg_)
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
    skillDmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.skillDmgAtk, dm.skill.skillDmgEleMas],
      'skill'
    ),
    nefer1Dmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.nefer1Atk, dm.skill.nefer1EleMas],
      'charged',
      undefined,
      a1VeilStacks_pp_mult_,
      'skill'
    ),
    nefer2Dmg: threshold(
      input.constellation,
      6,
      lunarDmgNode(
        sum(percent(dm.constellation6.nefer2Dmg), c1_ppLunarbloom_addlMv),
        'eleMas',
        'lunarbloom',
        undefined,
        a1VeilStacks_pp_mult_
      ),
      splitScaleDmgNode(
        ['atk', 'eleMas'],
        [dm.skill.nefer2Atk, dm.skill.nefer2EleMas],
        'charged',
        undefined,
        a1VeilStacks_pp_mult_,
        'skill'
      )
    ),
    shade1Dmg: lunarDmgNode(
      sum(
        subscript(input.total.skillIndex, dm.skill.shade1, { unit: '%' }),
        c1_ppLunarbloom_addlMv
      ),
      'eleMas',
      'lunarbloom',
      undefined,
      a1VeilStacks_pp_mult_
    ),
    shade2Dmg: lunarDmgNode(
      sum(
        subscript(input.total.skillIndex, dm.skill.shade2, { unit: '%' }),
        c1_ppLunarbloom_addlMv
      ),
      'eleMas',
      'lunarbloom',
      undefined,
      a1VeilStacks_pp_mult_
    ),
    shade3Dmg: lunarDmgNode(
      sum(
        subscript(input.total.skillIndex, dm.skill.shade3, { unit: '%' }),
        c1_ppLunarbloom_addlMv
      ),
      'eleMas',
      'lunarbloom',
      undefined,
      a1VeilStacks_pp_mult_
    ),
  },
  burst: {
    hit1: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.burst.hit1Atk, dm.burst.hit1EleMas],
      'burst'
    ),
    hit2: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.burst.hit2Atk, dm.burst.hit2EleMas],
      'burst'
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      lunarDmgNode(
        sum(percent(dm.constellation6.dmg2), c1_ppLunarbloom_addlMv),
        'eleMas',
        'lunarbloom',
        undefined,
        a1VeilStacks_pp_mult_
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
    burst_dmg_: burstVeilsAbsorbed_burst_dmg_,
    eleMas: a1MaxVeilEm_eleMas,
    lunarbloom_specialDmg_: c6Gleam_lunarbloom_specialDmg_,
  },
  teamBuff: {
    premod: {
      lunarbloom_baseDmg_: a0_lunarbloom_baseDmg_,
      dendro_enemyRes_: c4ShadowDance_dendro_enemyRes_,
    },
  },
  flags: { isMoonsign: constant(1) },
})
