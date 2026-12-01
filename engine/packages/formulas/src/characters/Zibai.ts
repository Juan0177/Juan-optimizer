import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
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
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Zibai' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = -1,
  s = -1,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[(a += 2)], // 3x2
      skillParam_gen.auto[++a], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[(a += 2)], // x2
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    stride1Dmg: skillParam_gen.skill[++s],
    stride2Dmg: skillParam_gen.skill[++s],
    shift4GleamDmg: skillParam_gen.skill[++s],
    duration: skillParam_gen.skill[++s][0],
    cd: skillParam_gen.skill[++s][0],
    shift1Dmg: skillParam_gen.skill[++s],
    shift2Dmg: skillParam_gen.skill[++s],
    shift3Dmg: skillParam_gen.skill[(s += 2)], // x2
    shift4Dmg: skillParam_gen.skill[++s],
    shiftCaDmg: skillParam_gen.skill[(s += 2)], // x2
  },
  burst: {
    skill1Dmg: skillParam_gen.burst[b++],
    skill2Dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    stride_dmgInc: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    geo_def_: skillParam_gen.passive2[0][0],
    hydro_eleMas: skillParam_gen.passive2[1][0],
  },
  passive3: {
    base_lunarcrystallize_dmg_: skillParam_gen.passive3![0][0],
    maxBase_lunarcrystallize_dmg_: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    stride_lunarcrystallize_dmg_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    lunarcrystallize_dmg_: skillParam_gen.constellation2[0],
    stride_dmgInc: skillParam_gen.constellation2[1],
  },
  constellation4: {
    shift4_mult_: skillParam_gen.constellation4[0],
  },
  constellation6: {
    stride_lunarcrystallize_dmg_: skillParam_gen.constellation6[0],
    duration: 3,
  },
} as const

export const a0_lunarcrystallize_baseDmg_ = min(
  prod(
    percent(dm.passive3.base_lunarcrystallize_dmg_),
    input.total.def,
    1 / 100
  ),
  percent(dm.passive3.maxBase_lunarcrystallize_dmg_)
)

export const [condA1MoonfallPath, condA1Moonfall] = cond(key, 'a1Moonfall')
export const a1Moonfall_stride_dmgInc = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      condA1Moonfall,
      'on',
      prod(percent(dm.passive1.stride_dmgInc), input.total.def)
    )
  ),
  { name: ct.ch('stride_dmgInc') }
)

export const a4Geo_def_ = greaterEq(
  input.asc,
  4,
  prod(sum(tally.geo, -1), percent(dm.passive2.geo_def_)),
  {
    path: 'def_',
  }
)
export const a4Hydro_eleMas = greaterEq(
  input.asc,
  4,
  prod(tally.hydro, dm.passive2.hydro_eleMas)
)

export const [condC1FirstStridePath, condC1FirstStride] = cond(
  key,
  'c1FirstStride'
)
export const c1FirstStride_stride_lunarcrystallize_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    equal(
      condC1FirstStride,
      'on',
      dm.constellation1.stride_lunarcrystallize_dmg_
    )
  ),
  {
    name: ct.ch('stride_lunarcrystallize_dmg_'),
    variant: 'lunarcrystallize',
    unit: '%',
  }
)

export const [condC2ShiftModePath, condC2ShiftMode] = cond(key, 'c2ShiftMode')
export const c2ShiftMode_lunarcrystallize_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(condC2ShiftMode, 'on', dm.constellation2.lunarcrystallize_dmg_),
  { path: 'lunarcrystallize_dmg_' }
)

export const c2Moonfall_stride_dmgInc = infoMut(
  greaterEq(
    input.constellation,
    2,
    greaterEq(
      input.asc,
      1,
      greaterEq(
        tally.moonsign,
        2,
        equal(
          condA1Moonfall,
          'on',
          prod(percent(dm.constellation2.stride_dmgInc), input.total.def)
        )
      )
    )
  ),
  { name: ct.ch('stride_dmgInc') }
)

export const [condC4SplendorPath, condC4Splendor] = cond(key, 'c4Splendor')
export const c4Splendor_shift_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.constellation,
      4,
      equal(condC4Splendor, 'on', percent(dm.constellation4.shift4_mult_ - 1))
    )
  ),
  {
    name: ct.ch('shift_lunarcrystallize_mult_'),
    variant: 'lunarcrystallize',
    unit: '%',
    pivot: true,
  }
)

export const [condC6PointPath, condC6Point] = cond(key, 'c6Point')
export const c6PointArr = range(1, 30)
export const c6Point_lunar_specialDmg_ = greaterEq(
  input.constellation,
  6,
  prod(
    percent(dm.constellation6.stride_lunarcrystallize_dmg_),
    lookup(
      condC6Point,
      objKeyMap(c6PointArr, (point) => constant(point)),
      naught
    )
  )
)

const strideAddl = {
  premod: {
    lunarcrystallize_dmgInc: sum(
      a1Moonfall_stride_dmgInc,
      c2Moonfall_stride_dmgInc
    ),
    lunarcrystallize_dmg_: c1FirstStride_stride_lunarcrystallize_dmg_,
  },
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    // The mode's cast is a real zero-damage hit (gcsim's "Lunar Phase Shift (0 dmg)")
    castDmg: constant(0),
    shift1Dmg: dmgNode(
      'def',
      dm.skill.shift1Dmg,
      'normal',
      hitEle.geo,
      undefined,
      'skill'
    ),
    shift2Dmg: dmgNode(
      'def',
      dm.skill.shift2Dmg,
      'normal',
      hitEle.geo,
      undefined,
      'skill'
    ),
    shift3Dmg: dmgNode(
      'def',
      dm.skill.shift3Dmg,
      'normal',
      hitEle.geo,
      undefined,
      'skill'
    ),
    shift4Dmg: dmgNode(
      'def',
      dm.skill.shift4Dmg,
      'normal',
      hitEle.geo,
      undefined,
      'skill'
    ),
    shiftCaDmg: dmgNode(
      'def',
      dm.skill.shiftCaDmg,
      'charged',
      hitEle.geo,
      undefined,
      'skill'
    ),
    stride1Dmg: dmgNode('def', dm.skill.stride1Dmg, 'skill', strideAddl),
    stride2Dmg: lunarDmgNode(
      subscript(input.total.skillIndex, dm.skill.stride2Dmg, { unit: '%' }),
      'def',
      'lunarcrystallize',
      strideAddl
    ),
    shift4GleamDmg: greaterEq(
      tally.moonsign,
      2,
      lunarDmgNode(
        subscript(input.total.skillIndex, dm.skill.shift4GleamDmg, {
          unit: '%',
        }),
        'def',
        'lunarcrystallize',
        undefined,
        c4Splendor_shift_mult_
      )
    ),
  },
  burst: {
    skill1Dmg: dmgNode('def', dm.burst.skill1Dmg, 'burst'),
    skill2Dmg: lunarDmgNode(
      subscript(input.total.burstIndex, dm.burst.skill2Dmg, { unit: '%' }),
      'def',
      'lunarcrystallize'
    ),
  },
  passive1: {
    a1Moonfall_stride_dmgInc,
  },
  passive3: {
    a0_lunarcrystallize_baseDmg_,
  },
  constellation2: {
    c2Moonfall_stride_dmgInc,
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    def_: a4Geo_def_,
    eleMas: a4Hydro_eleMas,
    lunarcrystallize_specialDmg_: c6Point_lunar_specialDmg_,
  },
  teamBuff: {
    premod: {
      lunarcrystallize_dmg_: c2ShiftMode_lunarcrystallize_dmg_,
      lunarcrystallize_baseDmg_: a0_lunarcrystallize_baseDmg_,
    },
  },
  flags: { isMoonsign: constant(1) },
})
infoMut(dmgFormulas.charged.dmg, { multi: 2 })
infoMut(dmgFormulas.skill.shift3Dmg, { multi: 2 })
infoMut(dmgFormulas.skill.shiftCaDmg, { multi: 2 })
