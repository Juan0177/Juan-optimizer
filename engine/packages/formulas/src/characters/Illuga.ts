import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Illuga' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3 (1)
      skillParam_gen.auto[++a], // 3 (2)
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
    pressDmgEleMas: skillParam_gen.skill[s++],
    pressDmgDef: skillParam_gen.skill[s++],
    holdDmgEleMas: skillParam_gen.skill[s++],
    holdDmgDef: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmgEleMas: skillParam_gen.burst[b++],
    skillDmgDef: skillParam_gen.burst[b++],
    geo_dmgInc: skillParam_gen.burst[b++],
    lunarcrystallize_dmgInc: skillParam_gen.burst[b++],
    stacksGainedBurst: skillParam_gen.burst[b++][0],
    stacksGainedConstruct: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    critRate_: skillParam_gen.passive1[0][0],
    critDMG_: skillParam_gen.passive1[1][0],
    critRate_again: skillParam_gen.passive1[2][0],
    critDMG_again: skillParam_gen.passive1[3][0],
    gleamEleMas: skillParam_gen.passive1[4][0],
    duration: skillParam_gen.passive1[5][0],
  },
  passive2: {
    geo_dmgInc: [
      -1,
      skillParam_gen.passive2[0][0],
      skillParam_gen.passive2[1][0],
      skillParam_gen.passive2[2][0],
      skillParam_gen.passive2[2][0],
    ],
    lunarcrystallize_dmgInc: [
      -1,
      skillParam_gen.passive2[3][0],
      skillParam_gen.passive2[4][0],
      skillParam_gen.passive2[5][0],
      skillParam_gen.passive2[5][0],
    ],
  },
  passive: {
    movementSpd_: skillParam_gen.passive![0][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmgEleMas: skillParam_gen.constellation2[0],
    dmgDef: skillParam_gen.constellation2[1],
  },
  constellation4: {
    def: skillParam_gen.constellation4[0],
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    critRate_again: skillParam_gen.constellation6[2],
    critDMG_again: skillParam_gen.constellation6[3],
    gleamEleMas: skillParam_gen.constellation6[4],
    duration: skillParam_gen.constellation6[5],
  },
} as const

export const [condBurstSongPath, condBurstSong] = cond(key, 'burstSong')
export const burstSong_geo_dmgIncDisp = equal(
  condBurstSong,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.geo_dmgInc, { unit: '%' }),
    input.total.eleMas
  ),
  { path: 'geo_dmgInc', isTeamBuff: true }
)
const burstSong_geo_dmgInc = equal(
  input.activeCharKey,
  target.charKey,
  burstSong_geo_dmgIncDisp
)
export const burstSong_lunarcrystallize_directDmgIncDisp = equal(
  condBurstSong,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.lunarcrystallize_dmgInc, {
      unit: '%',
    }),
    input.total.eleMas
  ),
  { path: 'lunarcrystallize_directDmgInc', isTeamBuff: true }
)
const burstSong_lunarcrystallize_directDmgInc = equal(
  input.activeCharKey,
  target.charKey,
  burstSong_lunarcrystallize_directDmgIncDisp
)

export const [condA1AfterSkillBurstPath, condA1AfterSkillBurst] = cond(
  key,
  'a1AfterSkillBurst'
)
export const a1AfterSkillBurst_geo_critRate_disp = greaterEq(
  input.asc,
  1,
  equal(
    condA1AfterSkillBurst,
    'on',
    threshold(
      input.constellation,
      6,
      dm.constellation6.critRate_,
      dm.passive1.critRate_
    )
  ),
  { path: 'geo_critRate_', isTeamBuff: true }
)
const a1AfterSkillBurst_geo_critRate_ = unequal(
  target.charKey,
  key,
  a1AfterSkillBurst_geo_critRate_disp
)
export const a1AfterSkillBurst_geo_critDMG_disp = greaterEq(
  input.asc,
  1,
  equal(
    condA1AfterSkillBurst,
    'on',
    threshold(
      input.constellation,
      6,
      dm.constellation6.critDMG_,
      dm.passive1.critDMG_
    )
  ),
  { path: 'geo_critDMG_', isTeamBuff: true }
)
const a1AfterSkillBurst_geo_critDMG_ = unequal(
  target.charKey,
  key,
  a1AfterSkillBurst_geo_critDMG_disp
)
export const a1AfterSkillBurstGleam_eleMasDisp = greaterEq(
  input.asc,
  1,
  greaterEq(
    tally.moonsign,
    2,
    equal(
      condA1AfterSkillBurst,
      'on',
      threshold(
        input.constellation,
        6,
        dm.constellation6.gleamEleMas,
        dm.passive1.gleamEleMas
      )
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const a1AfterSkillBurstGleam_eleMas = unequal(
  target.charKey,
  key,
  a1AfterSkillBurstGleam_eleMasDisp
)

const hydroGeoCount = min(3, sum(tally.geo, tally.hydro))
export const a4Song_geo_dmgIncDisp = greaterEq(
  input.asc,
  4,
  equal(
    condBurstSong,
    'on',
    greaterEq(
      hydroGeoCount,
      1,
      prod(
        subscript(hydroGeoCount, [...dm.passive2.geo_dmgInc], { unit: '%' }),
        input.total.eleMas
      )
    )
  ),
  { path: 'geo_dmgInc', isTeamBuff: true }
)
const a4Song_geo_dmgInc = equal(
  input.activeCharKey,
  target.charKey,
  a4Song_geo_dmgIncDisp
)
export const a4Song_lunarcrystallize_directDmgIncDisp = greaterEq(
  input.asc,
  4,
  equal(
    condBurstSong,
    'on',
    greaterEq(
      hydroGeoCount,
      1,
      prod(
        subscript(hydroGeoCount, [...dm.passive2.lunarcrystallize_dmgInc], {
          unit: '%',
        }),
        input.total.eleMas
      )
    )
  ),
  { path: 'lunarcrystallize_directDmgInc', isTeamBuff: true }
)
const a4Song_lunarcrystallize_directDmgInc = equal(
  input.activeCharKey,
  target.charKey,
  a4Song_lunarcrystallize_directDmgIncDisp
)

export const [condC4BurstActivePath, condC4BurstActive] = cond(
  key,
  'c4BurstActive'
)
export const c4BurstActive_defDisp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condC4BurstActive, 'on', dm.constellation4.def)
  ),
  { path: 'def', isTeamBuff: true }
)
const [, condC4Recipient] = cond(key, 'c4Recipient')
const c4BurstActive_def = sum(
  equal(input.activeCharKey, target.charKey, c4BurstActive_defDisp),
  greaterEq(
    input.constellation,
    4,
    equal(condC4Recipient, 'on', dm.constellation4.def)
  )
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
    pressDmg: splitScaleDmgNode(
      ['eleMas', 'def'],
      [dm.skill.pressDmgEleMas, dm.skill.pressDmgDef],
      'skill'
    ),
    holdDmg: splitScaleDmgNode(
      ['eleMas', 'def'],
      [dm.skill.holdDmgEleMas, dm.skill.holdDmgDef],
      'skill'
    ),
  },
  burst: {
    skillDmg: splitScaleDmgNode(
      ['eleMas', 'def'],
      [dm.burst.skillDmgEleMas, dm.burst.skillDmgDef],
      'burst'
    ),
    burstSong_geo_dmgIncDisp,
    burstSong_lunarcrystallize_dmgIncDisp:
      burstSong_lunarcrystallize_directDmgIncDisp,
  },
  passive2: {
    a4Song_geo_dmgIncDisp,
    a4Song_lunarcrystallize_dmgIncDisp:
      a4Song_lunarcrystallize_directDmgIncDisp,
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        sum(
          prod(percent(dm.constellation2.dmgEleMas), input.total.eleMas),
          prod(percent(dm.constellation2.dmgDef), input.total.def)
        ),
        'burst'
      )
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      burstBoost: burstC3,
      skillBoost: skillC5,
    },
    teamBuff: {
      premod: {
        geo_dmgInc: burstSong_geo_dmgInc,
        lunarcrystallize_directDmgInc: burstSong_lunarcrystallize_directDmgInc,
        geo_critRate_: a1AfterSkillBurst_geo_critRate_,
        geo_critDMG_: a1AfterSkillBurst_geo_critDMG_,
        eleMas: a1AfterSkillBurstGleam_eleMas,
        def: c4BurstActive_def,
      },
    },
    flags: { isMoonsign: constant(1) },
  },
  {
    teamBuff: {
      premod: {
        geo_dmgInc: a4Song_geo_dmgInc,
        lunarcrystallize_directDmgInc: a4Song_lunarcrystallize_directDmgInc,
      },
    },
  }
)
