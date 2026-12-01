import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lunarDmgNode,
  min,
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Ineffa' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3.1
      skillParam_gen.auto[++a], // 3.2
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
    skillDmg: skillParam_gen.skill[s++],
    shieldMult: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    birgittaDmg: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    birgittaDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg: skillParam_gen.passive1[0][0],
    3.5: skillParam_gen.passive1[1][0],
  },
  passive2: {
    eleMasFromAtk: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  passive3: {
    lunarcharged_base_dmg_per100: skillParam_gen.passive3![0][0],
    max: skillParam_gen.passive3![1][0],
  },
  constellation1: {
    lunarcharged_dmg_: skillParam_gen.constellation1[0],
    max: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    cd: skillParam_gen.constellation6[1],
  },
} as const

const skillShield = shieldNodeTalent(
  'atk',
  dm.skill.shieldMult,
  dm.skill.shieldFlat,
  'skill'
)

export const a0_base_lc_dmg_ = min(
  prod(
    input.total.atk,
    1 / 100,
    percent(dm.passive3.lunarcharged_base_dmg_per100)
  ),
  percent(dm.passive3.max)
)

export const [condA4AfterBurstPath, condA4AfterBurst] = cond(
  key,
  'a4AfterBurst'
)
export const a4AfterBurst_eleMasDisp = infoMut(
  greaterEq(
    input.asc,
    4,
    equal(
      condA4AfterBurst,
      'on',
      prod(input.premod.atk, percent(dm.passive2.eleMasFromAtk))
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const a4AfterBurst_eleMas = greaterEq(
  sum(
    equal(input.activeCharKey, target.charKey, 1),
    equal(key, target.charKey, 1)
  ),
  1,
  a4AfterBurst_eleMasDisp
)

export const [condC1AfterShieldPath, condC1AfterShield] = cond(
  key,
  'c1AfterShield'
)
export const c1AfterShield_lc_dmg_ = greaterEq(
  input.constellation,
  1,
  equal(
    condC1AfterShield,
    'on',
    min(
      prod(
        input.total.atk,
        1 / 100,
        percent(dm.constellation1.lunarcharged_dmg_)
      ),
      percent(dm.constellation1.max)
    )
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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    shield: skillShield,
    shieldElectro: shieldElement('electro', skillShield),
    birgittaDmg: dmgNode('atk', dm.skill.birgittaDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
  },
  passive: {
    a0_base_lc_dmg_,
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      lunarDmgNode(percent(dm.passive1.dmg), 'atk', 'lunarcharged')
    ),
  },
  passive2: {
    a4AfterBurst_eleMasDisp,
  },
  constellation1: {
    c1AfterShield_lc_dmg_,
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      lunarDmgNode(percent(dm.constellation2.dmg), 'atk', 'lunarcharged')
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      lunarDmgNode(percent(dm.constellation6.dmg), 'atk', 'lunarcharged')
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
  },
  teamBuff: {
    premod: {
      lunarcharged_baseDmg_: a0_base_lc_dmg_,
      lunarcharged_dmg_: c1AfterShield_lc_dmg_,
    },
    total: {
      eleMas: a4AfterBurst_eleMas,
    },
  },
  flags: { isMoonsign: constant(1) },
})
