import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1LockSilver_blossom_dmgInc,
  burstC5,
  c1LockAfterSkill_def_,
  c2LockFatalStacks_eleMas,
  c2_burst_dmgInc,
  c4LockAfterJump_plunging_impact_dmg_disp,
  c4_plunging_dmg_disp,
  c6LockAfterDestroy_fatal_dmgInc,
  c6_Crystal_all_dmg_disp,
  condA1LockSilver,
  condA1LockSilverPath,
  condBurstUsed,
  condBurstUsedPath,
  condC1LockAfterSkill,
  condC1LockAfterSkillPath,
  condC2Stacks,
  condC2StacksPath,
  condC4LockAfterJump,
  condC4LockAfterJumpPath,
  condC6Crystallize,
  condC6CrystallizePath,
  condC6LockAfterDestroy,
  condC6LockAfterDestroyPath,
  condLockCreateSilver,
  condLockCreateSilverPath,
  condLockCreateSolar,
  condLockCreateSolarPath,
  condLockHomework,
  condLockHomeworkPath,
  condP1EnemyHp,
  condP1EnemyHpPath,
  condSkillInField,
  condSkillInFieldPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockCreateSilver_burst_dmg_,
  lockCreateSilver_charged_dmg_,
  lockCreateSilver_normal_dmg_,
  lockCreateSilver_plunging_dmg_,
  lockCreateSilver_skill_dmg_,
  lockCreateSolar_burst_dmg_,
  lockCreateSolar_charged_dmg_,
  lockCreateSolar_normal_dmg_,
  lockCreateSolar_plunging_dmg_,
  lockCreateSolar_skill_dmg_,
  lockHomework_hexerei,
  p1_blossom_dmg_,
  p2Burst_eleMas,
  skillC3,
} = characterFormulas.Albedo

const ct = charTemplates(key, lockHomework_hexerei)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stamina,
        },
      ],
    },
    {
      text: ct.chg('auto.fields.plunging'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.plunging.dmg, {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.low, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.high, {
            name: stg('plunging.high'),
          }),
        },
      ],
    },
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.blossom, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.ch('blossomCD'),
          value: dm.skill.blossomCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive1', {
      value: condP1EnemyHp,
      path: condP1EnemyHpPath,
      name: st('enemyLessPercentHP', { percent: dm.passive1.hpThresh }),
      states: {
        belowHp: {
          fields: [
            {
              node: infoMut(p1_blossom_dmg_, { name: ct.ch('blossomDmg_') }),
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          text: ct.ch('enerPerBlossom'),
          value: dm.constellation1.blossomEner,
          fixed: 1,
        },
      ],
    }),
    ct.condTem('constellation1', {
      canShow: lockHomework_hexerei,
      path: condC1LockAfterSkillPath,
      value: condC1LockAfterSkill,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: c1LockAfterSkill_def_,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condSkillInField,
      path: condSkillInFieldPath,
      name: st('activeCharField'),
      teamBuff: true,
      states: {
        skillInField: {
          fields: [
            {
              node: c4_plunging_dmg_disp,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4LockAfterJump,
      path: condC4LockAfterJumpPath,
      name: ct.ch('c4JumpCond'),
      canShow: lockHomework_hexerei,
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c4LockAfterJump_plunging_impact_dmg_disp,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      value: condC6Crystallize,
      path: condC6CrystallizePath,
      name: st('protectedByShieldCrystalOrLunar'),
      canShow: equal(condSkillInField, 'skillInField', 1),
      teamBuff: true,
      states: {
        c6Crystallize: {
          fields: [
            {
              node: c6_Crystal_all_dmg_disp,
            },
          ],
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.blossom, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('passive2', {
      value: condBurstUsed,
      path: condBurstUsedPath,
      name: st('afterUse.burst'),
      teamBuff: true,
      states: {
        burstUsed: {
          fields: [
            {
              node: p2Burst_eleMas,
            },
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      value: condC2Stacks,
      path: condC2StacksPath,
      teamBuff: true,
      name: ct.ch('c2Stacks'),
      states: Object.fromEntries(
        range(1, dm.constellation2.maxStacks).map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              {
                node: c2_burst_dmgInc,
              },
              {
                node: infoMut(c2LockFatalStacks_eleMas, {
                  path: 'eleMas',
                  isTeamBuff: true,
                }),
              },
            ],
          },
        ])
      ),
    }),
    ct.condTem('constellation6', {
      value: condC6LockAfterDestroy,
      path: condC6LockAfterDestroyPath,
      canShow: lockHomework_hexerei,
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c6LockAfterDestroy_fatal_dmgInc, {
                name: ct.ch('fatalBlossom_dmgInc'),
              }),
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      path: condA1LockSilverPath,
      value: condA1LockSilver,
      name: ct.ch('a1LockCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a1LockSilver_blossom_dmgInc, {
                name: ct.ch('transBlossom_dmgInc'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockHomeworkPath,
      value: condLockHomework,
      teamBuff: true,
      name: st('hexerei.homeworkDone'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.becomeHexerei', {
                val: `$t(charNames_gen:${key})`,
              }),
            },
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      path: condLockCreateSolarPath,
      value: condLockCreateSolar,
      teamBuff: true,
      name: ct.ch('createSolar'),
      states: {
        on: {
          fields: [
            {
              node: lockCreateSolar_normal_dmg_,
            },
            {
              node: lockCreateSolar_charged_dmg_,
            },
            {
              node: lockCreateSolar_plunging_dmg_,
            },
            {
              node: lockCreateSolar_skill_dmg_,
            },
            {
              node: lockCreateSolar_burst_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.teamDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      path: condLockCreateSilverPath,
      value: condLockCreateSilver,
      teamBuff: true,
      name: ct.ch('createSilver'),
      states: {
        on: {
          fields: [
            {
              node: lockCreateSilver_normal_dmg_,
            },
            {
              node: lockCreateSilver_charged_dmg_,
            },
            {
              node: lockCreateSilver_plunging_dmg_,
            },
            {
              node: lockCreateSilver_skill_dmg_,
            },
            {
              node: lockCreateSilver_burst_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.hexDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    },
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
