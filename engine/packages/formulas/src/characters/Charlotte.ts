import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allRegionKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Charlotte' satisfies CharacterKey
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
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    thornDmg: skillParam_gen.auto[8],
    thornInterval: skillParam_gen.auto[9][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    photoPressDmg: skillParam_gen.skill[s++],
    photoHoldDmg: skillParam_gen.skill[s++],
    snapMarkDmg: skillParam_gen.skill[s++],
    snapMarkInterval: skillParam_gen.skill[s++][0],
    snapMarkDuration: skillParam_gen.skill[s++][0],
    focusMarkDmg: skillParam_gen.skill[s++],
    focusMarkInterval: skillParam_gen.skill[s++][0],
    focusMarkDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    finisherCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    castHealBase: skillParam_gen.burst[b++],
    castHealFlat: skillParam_gen.burst[b++],
    skillDmg: skillParam_gen.burst[b++],
    kameraHealBase: skillParam_gen.burst[b++],
    kameraHealFlat: skillParam_gen.burst[b++],
    kameraDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cdReduction: skillParam_gen.passive1[0][0],
    triggers: skillParam_gen.passive1[1][0],
    cd: skillParam_gen.passive1[2][0],
  },
  passive2: {
    heal_: skillParam_gen.passive2[0][0],
    cryo_dmg_: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    healInterval: skillParam_gen.constellation1[0],
    heal: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation2: {
    atk1: skillParam_gen.constellation2[0],
    atk2: skillParam_gen.constellation2[1],
    atk3: skillParam_gen.constellation2[2],
    duration: skillParam_gen.constellation2[3],
  },
  constellation4: {
    dmg_: skillParam_gen.constellation4[0],
    energyRegen: skillParam_gen.constellation4[1],
    cd: skillParam_gen.constellation4[2],
    triggers: skillParam_gen.constellation4[3],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    heal: skillParam_gen.constellation6[1],
    cd: skillParam_gen.constellation6[2],
  },
} as const

export const numOtherFontainians = infoMut(sum(tally.fontaine, -1), {
  asConst: true,
})
export const a4_heal_ = greaterEq(
  input.asc,
  4,
  prod(numOtherFontainians, percent(dm.passive2.heal_))
)
export const numNonFontainians = infoMut(
  sum(
    ...Object.entries(tally)
      .filter(
        ([key]) =>
          (allRegionKeys as readonly string[]).includes(key) &&
          key !== 'fontaine'
      )
      .map(([_key, value]) => value)
  ),
  { asConst: true }
)
export const a4_cryo_dmg_ = greaterEq(
  input.asc,
  4,
  prod(numNonFontainians, percent(dm.passive2.cryo_dmg_))
)

export const c2HitArr = range(1, 3) as Array<1 | 2 | 3>
export const [condC2HitPath, condC2Hit] = cond(key, 'c2Hit')
export const c2Hit_atk_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2Hit,
    objKeyMap(c2HitArr, (hit) => percent(dm.constellation2[`atk${hit}`])),
    naught
  )
)

export const [condC4MarkedPath, condC4Marked] = cond(key, 'c4Marked')
export const c4Marked_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(condC4Marked, 'on', dm.constellation4.dmg_)
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    thornDmg: dmgNode('atk', dm.charged.thornDmg, 'normal', {
      hit: { reaction: constant('') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    photoPressDmg: dmgNode('atk', dm.skill.photoPressDmg, 'skill'),
    photoHoldDmg: dmgNode('atk', dm.skill.photoHoldDmg, 'skill'),
    snapMarkDmg: dmgNode('atk', dm.skill.snapMarkDmg, 'skill'),
    focusMarkDmg: dmgNode('atk', dm.skill.focusMarkDmg, 'skill'),
  },
  burst: {
    castHeal: healNodeTalent(
      'atk',
      dm.burst.castHealBase,
      dm.burst.castHealFlat,
      'burst'
    ),
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    kameraHeal: healNodeTalent(
      'atk',
      dm.burst.kameraHealBase,
      dm.burst.kameraHealFlat,
      'burst'
    ),
    kameraDmg: dmgNode('atk', dm.burst.kameraDmg, 'burst'),
  },
  constellation1: {
    heal: greaterEq(
      input.constellation,
      1,
      healNode('atk', dm.constellation1.heal, 0)
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'burst',
        { hit: { ele: constant('cryo') } }
      )
    ),
    heal: greaterEq(
      input.constellation,
      6,
      healNode('atk', percent(dm.constellation6.heal), 0)
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    heal_: a4_heal_,
    cryo_dmg_: a4_cryo_dmg_,
    atk_: c2Hit_atk_,
    burst_dmg_: c4Marked_burst_dmg_,
  },
})
