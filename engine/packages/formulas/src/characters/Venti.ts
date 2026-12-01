import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  absorbableEle,
  type CharacterKey,
  type ElementKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  type NumNode,
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Venti' satisfies CharacterKey
const elementKey = 'anemo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1x2
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4x2
      skillParam_gen.auto[a++], // 5
      skillParam_gen.auto[a++], // 6
    ],
    windsunder_mult_: skillParam_gen.auto[11],
  },
  charged: {
    aimed: skillParam_gen.auto[a++], // Aimed
    fully: skillParam_gen.auto[a++], // Fully-charged
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    pressDmg: skillParam_gen.skill[s++],
    pressCD: skillParam_gen.skill[s++][0],
    holdDmg: skillParam_gen.skill[s++],
    holdCD: skillParam_gen.skill[s++][0],
  },
  burst: {
    baseDmg: skillParam_gen.burst[b++],
    baseTicks: 20,
    absorbDmg: skillParam_gen.burst[b++],
    absorbTicks: 15,
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
  },
  // No real p3/constellation dm values :(
  passive3: {
    stam_: 0.2,
  },
  lockedPassive: {
    dmg_: skillParam_gen.lockedPassive![0][0],
    burst_mult_: skillParam_gen.lockedPassive![1][0],
    duration: skillParam_gen.lockedPassive![2][0],
  },
  constellation1: {
    dmgRatio: 0.33,
    windsunder_mult_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    res_: -0.12,
    duration: 10,
    resetChance: skillParam_gen.constellation2[0],
    skill_mult_: skillParam_gen.constellation2[1],
    extraSkillDuration: skillParam_gen.constellation2[2],
  },
  constellation4: {
    anemo_dmg_: 0.25,
    duration: 10,
  },
  constellation6: {
    res_: -0.2,
    duration: 10, // From KQM
    critDMG_: skillParam_gen.constellation6[0],
  },
} as const

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const p3_staminaGlidingDec_ = constant(dm.passive3.stam_)

export const [condBurstAbsorptionPath, condBurstAbsorption] = cond(
  key,
  'burstAbsorption'
)

export const [condC2Path, condC2] = cond(key, 'c2')
export const c2Hit_anemo_enemyRes_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2,
    {
      hit: compareEq(
        condLockHomework,
        'on',
        dm.constellation2.res_ * 2,
        dm.constellation2.res_
      ),
      launched: prod(dm.constellation2.res_, 2),
    },
    naught
  )
)
export const c2Hit_phys_enemyRes__ = { ...c2Hit_anemo_enemyRes_ }

export const [condC4Path, condC4] = cond(key, 'c4')
export const c4_anemo_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    4,
    unequal(
      condLockHomework,
      'on',
      equal(condC4, 'pickup', dm.constellation4.anemo_dmg_)
    )
  ),
  { path: 'anemo_dmg_' }
)

export const [condC6Path, condC6] = cond(key, 'c6')
export const c6_anemo_enemyRes_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6, 'takeDmg', dm.constellation6.res_)
  ),
  { path: 'anemo_enemyRes_' }
)
export const c6_ele_enemyRes_arr = Object.fromEntries(
  absorbableEle.map((ele) => [
    `${ele}_enemyRes_`,
    greaterEq(
      input.constellation,
      6,
      equal(
        condC6,
        'takeDmg',
        equal(ele, condBurstAbsorption, dm.constellation6.res_)
      )
    ),
  ])
)

export const [condLockBurstSwirlPath, condLockBurstSwirl] = cond(
  key,
  'lockBurstSwirl'
)
export const lockBurstSwirl_all_dmg_disp = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      equal(condLockBurstSwirl, 'on', dm.lockedPassive.dmg_)
    )
  ),
  { path: 'all_dmg_', isTeamBuff: true }
)
// The rotation engine tracks the original recipient separately from the burst's
// multiplier, since both effects keep running after that recipient leaves the field.
const [, condHexSwirlRecipient] = cond(key, 'hexSwirlRecipient')
const [, condBurstHexBuff] = cond(key, 'burstHexBuff')
const lockBurstSwirl_all_dmg_ = sum(
  equal(input.activeCharKey, target.charKey, lockBurstSwirl_all_dmg_disp),
  equal(condHexSwirlRecipient, 'on', dm.lockedPassive.dmg_)
)
export const lockBurstSwirl_burst_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      tally.hexerei,
      2,
      equal(
        condLockHomework,
        'on',
        lookup(
          condBurstHexBuff,
          {
            on: percent(dm.lockedPassive.burst_mult_ - 1),
            off: constant(0),
          },
          equal(
            condLockBurstSwirl,
            'on',
            percent(dm.lockedPassive.burst_mult_ - 1)
          )
        )
      )
    )
  ),
  { pivot: true }
)

export const [condLockC4SkillBurstPath, condLockC4SkillBurst] = cond(
  key,
  'lockC4SkillBurst'
)
export const lockC4SkillBurst_anemo_dmg_self = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condLockHomework,
      'on',
      equal(condLockC4SkillBurst, 'on', dm.constellation4.anemo_dmg_)
    )
  ),
  { path: 'anemo_dmg_' }
)
export const lockC4SkillBurst_anemo_dmg_activeDisp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condLockHomework,
      'on',
      equal(condLockC4SkillBurst, 'on', dm.constellation4.anemo_dmg_)
    )
  ),
  { path: 'anemo_dmg_', isTeamBuff: true }
)
const lockC4SkillBurst_anemo_dmg_active = equal(
  input.activeCharKey,
  target.charKey,
  unequal(target.charKey, key, lockC4SkillBurst_anemo_dmg_activeDisp)
)

export const lockC6_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condLockHomework,
    'on',
    equal(condC6, 'takeDmg', dm.constellation6.critDMG_)
  )
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [
        `hex${i}`,
        greaterEq(
          tally.hexerei,
          2,
          equal(
            condLockHomework,
            'on',
            dmgNode(
              'atk',
              arr,
              'normal',
              { hit: { ele: constant('anemo') } },
              subscript(input.total.autoIndex, dm.normal.windsunder_mult_, {
                unit: '%',
              })
            )
          )
        ),
      ])
    ),
  },
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fully: dmgNode('atk', dm.charged.fully, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    hold: dmgNode('atk', dm.skill.holdDmg, 'skill'),
  },
  burst: {
    base: dmgNode(
      'atk',
      dm.burst.baseDmg,
      'burst',
      undefined,
      lockBurstSwirl_burst_mult_
    ),
    absorb: unequal(
      condBurstAbsorption,
      undefined,
      dmgNode(
        'atk',
        dm.burst.absorbDmg,
        'burst',
        {
          hit: { ele: condBurstAbsorption },
        },
        lockBurstSwirl_burst_mult_
      )
    ),
  },
  constellation1: {
    aimed: greaterEq(
      input.constellation,
      1,
      customDmgNode(
        prod(
          percent(dm.constellation1.dmgRatio),
          subscript(input.total.autoIndex, dm.charged.aimed, { unit: '%' }),
          input.total.atk
        ),
        'charged'
      )
    ),
    fully: greaterEq(
      input.constellation,
      1,
      customDmgNode(
        prod(
          percent(dm.constellation1.dmgRatio),
          subscript(input.total.autoIndex, dm.charged.fully, { unit: '%' }),
          input.total.atk
        ),
        'charged',
        { hit: { ele: constant(elementKey) } }
      )
    ),
    ...objKeyMap(
      dm.normal.hitArr.map((_arr, i) => `hex${i}` as const),
      (_k, i) =>
        greaterEq(
          tally.hexerei,
          2,
          equal(
            condLockHomework,
            'on',
            dmgNode(
              'atk',
              dm.normal.hitArr[i],
              'normal',
              { hit: { ele: constant('anemo') } },
              prod(
                subscript(input.total.autoIndex, dm.normal.windsunder_mult_, {
                  unit: '%',
                }),
                percent(dm.constellation1.windsunder_mult_)
              )
            )
          )
        )
    ),
  } as Record<'aimed' | 'fully' | `hex${number}`, NumNode>,
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      equal(
        condLockHomework,
        'on',
        dmgNode(
          'atk',
          dm.skill.pressDmg,
          'skill',
          undefined,
          percent(dm.constellation2.skill_mult_)
        )
      )
    ),
  },
}

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC3,
    skillBoost: nodeC5,
    anemo_dmg_: sum(c4_anemo_dmg_, lockC4SkillBurst_anemo_dmg_self),
    staminaGlidingDec_: p3_staminaGlidingDec_,
    critDMG_: lockC6_critDMG_,
  },
  teamBuff: {
    premod: {
      anemo_enemyRes_: sum(c2Hit_anemo_enemyRes_, c6_anemo_enemyRes_),
      physical_enemyRes_: c2Hit_phys_enemyRes__,
      ...c6_ele_enemyRes_arr,
      all_dmg_: lockBurstSwirl_all_dmg_,
      anemo_dmg_: lockC4SkillBurst_anemo_dmg_active,
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
infoMut(dmgFormulas.constellation1.aimed, { multi: 2 })
infoMut(dmgFormulas.constellation1.fully, { multi: 2 })
infoMut(c2Hit_anemo_enemyRes_, { path: 'anemo_enemyRes_' })
infoMut(c2Hit_anemo_enemyRes_, { path: 'anemo_enemyRes_' })
infoMut(dmgFormulas.burst.base, { multi: dm.burst.baseTicks })
