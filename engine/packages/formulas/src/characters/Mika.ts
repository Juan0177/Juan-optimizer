import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Mika' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3
      skillParam_gen.auto[++a], // 4x2
      skillParam_gen.auto[(a += 2)], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stamina: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    arrowDmg: skillParam_gen.skill[s++],
    flareDmg: skillParam_gen.skill[s++],
    shardDmg: skillParam_gen.skill[s++],
    atkSPD_: skillParam_gen.skill[s++],
    soulwindDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    castHealBase: skillParam_gen.burst[b++],
    castHealHp: skillParam_gen.burst[b++],
    plumeHealBase: skillParam_gen.burst[b++],
    plumeHealHp: skillParam_gen.burst[b++],
    plumeInterval: skillParam_gen.burst[b++][0],
    plumeDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    physical_dmg_: skillParam_gen.passive1[0][0],
    maxStacks: skillParam_gen.passive1[1][0],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    energyRegenProcs: skillParam_gen.constellation4[1],
  },
  constellation6: {
    physical_critDMG_: skillParam_gen.constellation6[0],
    extraStacks: skillParam_gen.constellation6[1],
  },
} as const

export const [condInSoulwindPath, condInSoulwind] = cond(key, 'inSoulwind')
export const skillInSoulwind_atkSPD_disp = equal(
  condInSoulwind,
  'on',
  subscript(input.total.skillIndex, dm.skill.atkSPD_, {
    path: 'atkSPD_',
    isTeamBuff: true,
  })
)
const skillInSoulwind_atkSPD_ = equal(
  input.activeCharKey,
  target.charKey,
  skillInSoulwind_atkSPD_disp
)

export const [condA1DetectorStacksPath, condA1DetectorStacks] = cond(
  key,
  'a1DetectorStacks'
)
const detectorStacksArr = range(1, 5)
export const a1DetectorStacks_physical_dmg_disp = greaterEq(
  input.asc,
  1,
  equal(
    condInSoulwind,
    'on',
    lookup(
      condA1DetectorStacks,
      objKeyMap(detectorStacksArr, (stack) => {
        const totalPhysical_dmg_ = prod(
          stack,
          percent(dm.passive1.physical_dmg_)
        )
        // Check for A4 or C6
        if (stack === 4) {
          return greaterEq(
            sum(
              greaterEq(input.constellation, 6, 1),
              greaterEq(input.asc, 4, 1)
            ),
            1,
            totalPhysical_dmg_
          )
        }
        // Check for both A4 and C6
        else if (stack === 5) {
          return greaterEq(
            input.constellation,
            6,
            greaterEq(input.asc, 4, totalPhysical_dmg_)
          )
        }
        return totalPhysical_dmg_
      }),
      naught,
      { path: 'physical_dmg_', isTeamBuff: true }
    )
  )
)
const a1DetectorStacks_physical_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  a1DetectorStacks_physical_dmg_disp
)
export const [condC6CritPath, condC6Crit] = cond(key, 'c6Crit')
export const c6InSoulwind_physical_critDMG_disp = greaterEq(
  input.constellation,
  6,
  equal(
    condInSoulwind,
    'on',
    equal(condC6Crit, 'on', dm.constellation6.physical_critDMG_, {
      path: 'physical_critDMG_',
      isTeamBuff: true,
    })
  )
)
const c6InSoulwind_physical_critDMG_ = equal(
  input.activeCharKey,
  target.charKey,
  c6InSoulwind_physical_critDMG_disp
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
    arrowDmg: dmgNode('atk', dm.skill.arrowDmg, 'skill'),
    flareDmg: dmgNode('atk', dm.skill.flareDmg, 'skill'),
    shardDmg: dmgNode('atk', dm.skill.shardDmg, 'skill'),
  },
  burst: {
    castHeal: healNodeTalent(
      'hp',
      dm.burst.castHealHp,
      dm.burst.castHealBase,
      'burst'
    ),
    plumeHeal: healNodeTalent(
      'hp',
      dm.burst.plumeHealHp,
      dm.burst.plumeHealBase,
      'burst'
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
  },
  teamBuff: {
    premod: {
      atkSPD_: skillInSoulwind_atkSPD_,
      physical_dmg_: a1DetectorStacks_physical_dmg_,
      physical_critDMG_: c6InSoulwind_physical_critDMG_,
    },
  },
})
