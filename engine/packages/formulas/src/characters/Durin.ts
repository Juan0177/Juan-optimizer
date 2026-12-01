import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  one,
  percent,
  prod,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { any, cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Durin' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

let a = -1,
  s = 0,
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
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    purityDmg: skillParam_gen.skill[s++],
    darkDmg1: skillParam_gen.skill[s++],
    darkDmg2: skillParam_gen.skill[s++],
    darkDmg3: skillParam_gen.skill[s++],
    energyRegen: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    purityDmg1: skillParam_gen.burst[b++],
    purityDmg2: skillParam_gen.burst[b++],
    purityDmg3: skillParam_gen.burst[b++],
    darkDmg1: skillParam_gen.burst[b++],
    darkDmg2: skillParam_gen.burst[b++],
    darkDmg3: skillParam_gen.burst[b++],
    whiteDmg: skillParam_gen.burst[b++],
    decayDmg: skillParam_gen.burst[b++],
    whiteDuration: skillParam_gen.burst[b++][0],
    darkDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    enemyRes_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
    vaporize_dmg_: skillParam_gen.passive1[2][0],
    melt_dmg_: skillParam_gen.passive1[3][0],
  },
  passive2: {
    burst_dmg_mult_: skillParam_gen.passive2[0][0],
    max_burst_dmg_mult_: skillParam_gen.passive2[1][0],
    stackGain: skillParam_gen.passive2[2][0],
  },
  lockedPassive: {
    a1Mult_: skillParam_gen.lockedPassive![0][0],
  },
  constellation1: {
    stackGain: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    lightStackConsume: skillParam_gen.constellation1[2],
    lightDmgInc: skillParam_gen.constellation1[3],
    darkStackConsume: skillParam_gen.constellation1[4],
    darkDmgInc: skillParam_gen.constellation1[5],
  },
  constellation2: {
    duration: skillParam_gen.constellation2[0],
    buffDuration: skillParam_gen.constellation2[1],
    dmg_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    unknown20: skillParam_gen.constellation4[0],
    chanceNoStacks: skillParam_gen.constellation4[1],
    burst_dmg_: skillParam_gen.constellation4[2],
  },
  constellation6: {
    burst_defIgn_: skillParam_gen.constellation6[0],
    light_defRed_: skillParam_gen.constellation6[1],
    lightDuration: skillParam_gen.constellation6[2],
    dark_defIgn_: skillParam_gen.constellation6[3],
  },
} as const

export const [condBurstFormPath, condBurstForm] = cond(key, 'burstForm')

export const [condA1WhiteResPath, condA1WhiteRes] = cond(key, 'a1WhiteRes')
export const a1WhiteActive = any(
  1,
  equal(condBurstForm, 'white', 1),
  equal(condA1WhiteRes, 'on', 1)
)
export const [condA1WhiteDendroPath, condA1WhiteDendro] = cond(
  key,
  'a1WhiteDendro'
)
export const [condA1WhiteElectroPath, condA1WhiteElectro] = cond(
  key,
  'a1WhiteElectro'
)
export const [condA1WhiteAnemoPath, condA1WhiteAnemo] = cond(
  key,
  'a1WhiteAnemo'
)
export const [condA1WhiteGeoPath, condA1WhiteGeo] = cond(key, 'a1WhiteGeo')
export const a1White_pyro_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      a1WhiteActive,
      1,
      greaterEq(
        sum(
          equal(condA1WhiteDendro, 'dendro', 1),
          equal(condA1WhiteElectro, 'electro', 1),
          equal(condA1WhiteAnemo, 'anemo', 1),
          equal(condA1WhiteGeo, 'geo', 1)
        ),
        1,
        -dm.passive1.enemyRes_
      )
    )
  ),
  { path: 'pyro_enemyRes_', isTeamBuff: true }
)
export const a1White_dendro_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      a1WhiteActive,
      1,
      equal(condA1WhiteDendro, 'dendro', -dm.passive1.enemyRes_)
    )
  ),
  { path: 'dendro_enemyRes_', isTeamBuff: true }
)
export const a1White_electro_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      a1WhiteActive,
      1,
      equal(condA1WhiteElectro, 'electro', -dm.passive1.enemyRes_)
    )
  ),
  { path: 'electro_enemyRes_', isTeamBuff: true }
)
export const a1White_anemo_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      a1WhiteActive,
      1,
      equal(condA1WhiteAnemo, 'anemo', -dm.passive1.enemyRes_)
    )
  ),
  { path: 'anemo_enemyRes_', isTeamBuff: true }
)
export const a1White_geo_enemyRes_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      a1WhiteActive,
      1,
      equal(condA1WhiteGeo, 'geo', -dm.passive1.enemyRes_)
    )
  ),
  { path: 'geo_enemyRes_', isTeamBuff: true }
)

export const a1Dark_vaporize_dmg_ = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(condBurstForm, 'dark', dm.passive1.vaporize_dmg_)
  ),
  { path: 'vaporize_dmg_' }
)
export const a1Dark_melt_dmg_ = infoMut(
  greaterEq(input.asc, 1, equal(condBurstForm, 'dark', dm.passive1.melt_dmg_)),
  { path: 'melt_dmg_' }
)

export const [condA4StackPath, condA4Stack] = cond(key, 'a4Stack')
export const a4Stack_burstPeriodic_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.asc,
      4,
      equal(
        condA4Stack,
        'on',
        min(
          prod(percent(dm.passive2.burst_dmg_mult_), input.total.atk, 1 / 100),
          percent(dm.passive2.max_burst_dmg_mult_)
        )
      )
    )
  ),
  { pivot: true }
)

export const lockWhite_pyro_enemyRes_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1White_pyro_enemyRes_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'pyro_enemyRes_', isTeamBuff: true }
)
export const lockWhite_dendro_enemyRes_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1White_dendro_enemyRes_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'dendro_enemyRes_', isTeamBuff: true }
)
export const lockWhite_electro_enemyRes_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1White_electro_enemyRes_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'electro_enemyRes_', isTeamBuff: true }
)
export const lockWhite_anemo_enemyRes_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1White_anemo_enemyRes_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'anemo_enemyRes_', isTeamBuff: true }
)
export const lockWhite_geo_enemyRes_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1White_geo_enemyRes_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'geo_enemyRes_', isTeamBuff: true }
)
export const lockDark_vaporize_dmg_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1Dark_vaporize_dmg_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'vaporize_dmg_' }
)
export const lockDark_melt_dmg_ = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      prod(a1Dark_melt_dmg_, dm.lockedPassive.a1Mult_)
    )
  ),
  { path: 'melt_dmg_' }
)

export const [condC1StacksPath, condC1Stacks] = cond(key, 'c1Stacks')
export const c1StacksWhite_normal_dmgIncDisp = greaterEq(
  input.constellation,
  1,
  equal(
    condBurstForm,
    'white',
    equal(
      condC1Stacks,
      'on',
      prod(percent(dm.constellation1.lightDmgInc), input.total.atk)
    )
  )
)
export const c1StacksWhite_charged_dmgIncDisp = infoMut(
  { ...c1StacksWhite_normal_dmgIncDisp },
  { path: 'charged_dmgInc', isTeamBuff: true }
)
export const c1StacksWhite_plunging_dmgIncDisp = infoMut(
  { ...c1StacksWhite_normal_dmgIncDisp },
  { path: 'plunging_dmgInc', isTeamBuff: true }
)
export const c1StacksWhite_skill_dmgIncDisp = infoMut(
  { ...c1StacksWhite_normal_dmgIncDisp },
  { path: 'skill_dmgInc', isTeamBuff: true }
)
export const c1StacksWhite_burst_dmgIncDisp = infoMut(
  { ...c1StacksWhite_normal_dmgIncDisp },
  { path: 'burst_dmgInc', isTeamBuff: true }
)
const c1StacksWhite_normal_dmgInc = unequal(
  target.charKey,
  key,
  equal(input.activeCharKey, target.charKey, c1StacksWhite_normal_dmgIncDisp)
)
const c1StacksWhite_charged_dmgInc = unequal(
  target.charKey,
  key,
  equal(input.activeCharKey, target.charKey, c1StacksWhite_charged_dmgIncDisp)
)
const c1StacksWhite_plunging_dmgInc = unequal(
  target.charKey,
  key,
  equal(input.activeCharKey, target.charKey, c1StacksWhite_plunging_dmgIncDisp)
)
const c1StacksWhite_skill_dmgInc = unequal(
  target.charKey,
  key,
  equal(input.activeCharKey, target.charKey, c1StacksWhite_skill_dmgIncDisp)
)
const c1StacksWhite_burst_dmgInc = unequal(
  target.charKey,
  key,
  equal(input.activeCharKey, target.charKey, c1StacksWhite_burst_dmgIncDisp)
)

export const c1StacksDark_burst_dmgInc = greaterEq(
  input.constellation,
  1,
  equal(
    condBurstForm,
    'dark',
    equal(
      condC1Stacks,
      'on',
      prod(percent(dm.constellation1.darkDmgInc), input.total.atk)
    )
  )
)

export const [condC2AfterBurstPath, condC2AfterBurst] = cond(
  key,
  'c2AfterBurst'
)
export const [condC2HydroPath, condC2Hydro] = cond(key, 'c2Hydro')
export const [condC2CryoPath, condC2Cryo] = cond(key, 'c2Cryo')
export const c2AfterBurst_pyro_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      greaterEq(
        sum(
          equal(condC2Hydro, 'hydro', 1),
          equal(condC2Cryo, 'cryo', 1),
          equal(condA1WhiteDendro, 'dendro', 1),
          equal(condA1WhiteElectro, 'electro', 1),
          equal(condA1WhiteAnemo, 'anemo', 1),
          equal(condA1WhiteGeo, 'geo', 1)
        ),
        1,
        dm.constellation2.dmg_
      )
    )
  ),
  { path: 'pyro_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_hydro_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condC2Hydro, 'hydro', dm.constellation2.dmg_)
    )
  ),
  { path: 'hydro_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_cryo_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condC2Cryo, 'cryo', dm.constellation2.dmg_)
    )
  ),
  { path: 'cryo_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_dendro_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condA1WhiteDendro, 'dendro', dm.constellation2.dmg_)
    )
  ),
  { path: 'dendro_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_electro_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condA1WhiteElectro, 'electro', dm.constellation2.dmg_)
    )
  ),
  { path: 'electro_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_anemo_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condA1WhiteAnemo, 'anemo', dm.constellation2.dmg_)
    )
  ),
  { path: 'anemo_dmg_', isTeamBuff: true }
)
export const c2AfterBurst_geo_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(
      condC2AfterBurst,
      'on',
      equal(condA1WhiteGeo, 'geo', dm.constellation2.dmg_)
    )
  ),
  { path: 'geo_dmg_', isTeamBuff: true }
)

export const c4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  dm.constellation4.burst_dmg_
)

export const c6_burst_defIgn_ = infoMut(
  greaterEq(input.constellation, 6, dm.constellation6.burst_defIgn_),
  { unit: '%' }
)
export const [condC6LightBurstHitPath, condC6LightBurstHit] = cond(
  key,
  'c6LightBurstHit'
)
export const c6LightBurstHit_defRed_ = greaterEq(
  input.constellation,
  6,
  equal(condC6LightBurstHit, 'on', dm.constellation6.light_defRed_)
)
export const c6_dark_burst_defIgn_ = infoMut(
  greaterEq(input.constellation, 6, dm.constellation6.dark_defIgn_),
  { unit: '%' }
)

const lightBurstAddl = {
  premod: {
    enemyDefIgn_: c6_burst_defIgn_,
  },
}
const darkBurstAddl = {
  premod: {
    enemyDefIgn_: sum(c6_burst_defIgn_, c6_dark_burst_defIgn_),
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
    purityDmg: dmgNode('atk', dm.skill.purityDmg, 'skill'),
    darkDmg1: dmgNode('atk', dm.skill.darkDmg1, 'skill'),
    darkDmg2: dmgNode('atk', dm.skill.darkDmg2, 'skill'),
    darkDmg3: dmgNode('atk', dm.skill.darkDmg3, 'skill'),
  },
  burst: {
    purityDmg1: dmgNode('atk', dm.burst.purityDmg1, 'burst', lightBurstAddl),
    purityDmg2: dmgNode('atk', dm.burst.purityDmg2, 'burst', lightBurstAddl),
    purityDmg3: dmgNode('atk', dm.burst.purityDmg3, 'burst', lightBurstAddl),
    darkDmg1: dmgNode('atk', dm.burst.darkDmg1, 'burst', darkBurstAddl),
    darkDmg2: dmgNode('atk', dm.burst.darkDmg2, 'burst', darkBurstAddl),
    darkDmg3: dmgNode('atk', dm.burst.darkDmg3, 'burst', darkBurstAddl),
    whiteDmg: dmgNode(
      'atk',
      dm.burst.whiteDmg,
      'burst',
      lightBurstAddl,
      a4Stack_burstPeriodic_mult_
    ),
    decayDmg: dmgNode(
      'atk',
      dm.burst.decayDmg,
      'burst',
      darkBurstAddl,
      a4Stack_burstPeriodic_mult_
    ),
  },
  passive2: {
    a4Stack_burstPeriodic_mult_,
  },
  constellation1: {
    c1StacksWhite_normal_dmgIncDisp,
    c1StacksWhite_charged_dmgIncDisp,
    c1StacksWhite_plunging_dmgIncDisp,
    c1StacksWhite_skill_dmgIncDisp,
    c1StacksWhite_burst_dmgIncDisp,
    c1StacksDark_burst_dmgInc,
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    vaporize_dmg_: sum(a1Dark_vaporize_dmg_, lockDark_vaporize_dmg_),
    melt_dmg_: sum(a1Dark_melt_dmg_, lockDark_melt_dmg_),
    burst_dmgInc: c1StacksDark_burst_dmgInc,
    burst_dmg_: c4_burst_dmg_,
  },
  teamBuff: {
    premod: {
      pyro_enemyRes_: sum(a1White_pyro_enemyRes_, lockWhite_pyro_enemyRes_),
      dendro_enemyRes_: sum(
        a1White_dendro_enemyRes_,
        lockWhite_dendro_enemyRes_
      ),
      electro_enemyRes_: sum(
        a1White_electro_enemyRes_,
        lockWhite_electro_enemyRes_
      ),
      anemo_enemyRes_: sum(a1White_anemo_enemyRes_, lockWhite_anemo_enemyRes_),
      geo_enemyRes_: sum(a1White_geo_enemyRes_, lockWhite_geo_enemyRes_),
      normal_dmgInc: c1StacksWhite_normal_dmgInc,
      charged_dmgInc: c1StacksWhite_charged_dmgInc,
      plunging_dmgInc: c1StacksWhite_plunging_dmgInc,
      skill_dmgInc: c1StacksWhite_skill_dmgInc,
      burst_dmgInc: c1StacksWhite_burst_dmgInc,
      enemyDefRed_: c6LightBurstHit_defRed_,
      pyro_dmg_: c2AfterBurst_pyro_dmg_,
      hydro_dmg_: c2AfterBurst_hydro_dmg_,
      cryo_dmg_: c2AfterBurst_cryo_dmg_,
      dendro_dmg_: c2AfterBurst_dendro_dmg_,
      electro_dmg_: c2AfterBurst_electro_dmg_,
      anemo_dmg_: c2AfterBurst_anemo_dmg_,
      geo_dmg_: c2AfterBurst_geo_dmg_,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
infoMut(c1StacksWhite_normal_dmgIncDisp, {
  path: 'normal_dmgInc',
  isTeamBuff: true,
})
