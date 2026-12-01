import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Alhaitham' satisfies CharacterKey
export const elementKey = 'dendro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = -1,
  b = -1
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3x2
      skillParam_gen.auto[(a += 2)], // 4
      skillParam_gen.auto[++a], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a], // x2
    stamina: skillParam_gen.auto[(a += 2)][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    rushDmgAtk: skillParam_gen.skill[++s],
    rushDmgEm: skillParam_gen.skill[++s],
    atkInterval: skillParam_gen.skill[++s][0],
    mirrorDmgAtk: skillParam_gen.skill[++s],
    mirrorDmgEm: skillParam_gen.skill[++s],
    // mirrorDmgAtk2: skillParam_gen.skill[++s], // extras
    // mirrorDmgEm2: skillParam_gen.skill[++s],
    // mirrorDmgAtk3: skillParam_gen.skill[++s],
    // mirrorDmgEm3: skillParam_gen.skill[++s],
    mirrorRemovalInterval: skillParam_gen.skill[(s += 5)][0],
    cd: skillParam_gen.skill[++s][0],
  },
  burst: {
    instanceDmgAtk: skillParam_gen.burst[++b],
    instanceDmgEm: skillParam_gen.burst[++b],
    attackInstances: [
      skillParam_gen.burst[++b][0],
      skillParam_gen.burst[++b][0],
      skillParam_gen.burst[++b][0],
      skillParam_gen.burst[++b][0],
    ],
    cd: skillParam_gen.burst[++b][0],
    enerCost: skillParam_gen.burst[++b][0],
  },
  passive1: {
    cd: skillParam_gen.passive1[0][0],
  },
  passive2: {
    dmgInc: skillParam_gen.passive2[0][0],
    maxDmgInc: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    cdReduction: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    eleMas: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    numStacks: skillParam_gen.constellation2[2],
  },
  constellation4: {
    eleMas: skillParam_gen.constellation4[0],
    eleMasDuration: skillParam_gen.constellation4[1],
    dendro_dmg_: skillParam_gen.constellation4[2],
    dendroDuration: skillParam_gen.constellation4[3],
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const a4_skill_dmg_ = greaterEq(
  input.asc,
  4,
  min(
    prod(percent(dm.passive2.dmgInc), input.total.eleMas),
    percent(dm.passive2.maxDmgInc)
  )
)
export const a4_burst_dmg_ = infoMut(
  { ...a4_skill_dmg_ },
  { path: 'burst_dmg_' }
)

export const [condWithMirrorsPath, condWithMirrors] = cond(key, 'withMirrors')
const withMirrorsInfusion = equalStr(
  condWithMirrors,
  'on',
  constant(elementKey)
)

export const debateStacksArr = range(1, dm.constellation2.numStacks)
export const [condDebateStacksPath, condDebateStacks] = cond(
  key,
  'debateStacks'
)
export const c2DebateStacks_eleMas = greaterEq(
  input.constellation,
  2,
  lookup(
    condDebateStacks,
    objKeyMap(debateStacksArr, (stack) =>
      prod(stack, dm.constellation2.eleMas)
    ),
    naught
  )
)

export const mirrorsConsumedArr = range(0, 3)
export const [condMirrorsConsumedPath, condMirrorsConsumed] = cond(
  key,
  'mirrorsConsumed'
)
export const c4MirrorsConsumed_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    4,
    lookup(
      condMirrorsConsumed,
      objKeyMap(mirrorsConsumedArr, (count) =>
        prod(count, dm.constellation4.eleMas)
      ),
      naught
    )
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c4MirrorsConsumed_eleMas = unequal(
  input.activeCharKey,
  key,
  c4MirrorsConsumed_eleMasDisp
)
export const c4MirrorsGenerated_dendro_dmg_ = greaterEq(
  input.constellation,
  4,
  compareEq(
    input.constellation,
    6,
    unequal(
      condMirrorsConsumed,
      undefined,
      prod(3, percent(dm.constellation4.dendro_dmg_))
    ),
    lookup(
      condMirrorsConsumed,
      objKeyMap(mirrorsConsumedArr, (count) =>
        prod(3 - count, percent(dm.constellation4.dendro_dmg_))
      ),
      naught
    )
  )
)

export const [condExcessMirrorPath, condExcessMirror] = cond(
  key,
  'excessMirror'
)
export const c6ExcessMirror_critRate_ = greaterEq(
  input.constellation,
  6,
  equal(condExcessMirror, 'on', dm.constellation6.critRate_)
)
export const c6ExcessMirror_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condExcessMirror, 'on', dm.constellation6.critDMG_)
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
    rushDmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.rushDmgAtk, dm.skill.rushDmgEm],
      'skill'
    ),
    mirrorDmg1: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.skill.mirrorDmgAtk, dm.skill.mirrorDmgEm],
      'skill',
      { premod: { skill_dmg_: a4_skill_dmg_ } }
    ),
  },
  burst: {
    instanceDmg: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.burst.instanceDmgAtk, dm.burst.instanceDmgEm],
      'burst',
      { premod: { burst_dmg_: a4_burst_dmg_ } }
    ),
  },
  passive2: {
    a4SkillDmgBonus: a4_skill_dmg_,
    a4BurstDmgBonus: a4_burst_dmg_,
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      eleMas: c4MirrorsConsumed_eleMas,
    },
  },
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    dendro_dmg_: c4MirrorsGenerated_dendro_dmg_,
    eleMas: c2DebateStacks_eleMas,
    critRate_: c6ExcessMirror_critRate_,
    critDMG_: c6ExcessMirror_critDMG_,
  },
  infusion: {
    nonOverridableSelf: withMirrorsInfusion,
  },
})
infoMut(dmgFormulas.charged.dmg, { multi: 2 })
infoMut(a4_skill_dmg_, { unit: '%' })
