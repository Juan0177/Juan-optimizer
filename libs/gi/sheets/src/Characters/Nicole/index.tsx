import { any, characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4NicoleGuidanceActive_atk,
  burstC5,
  c2GraceActive_atk,
  c2GuidanceActive_eleRes_obj,
  c4Pathfinder_burst_dmgInc,
  c4Pathfinder_charged_dmgInc,
  c4Pathfinder_normal_dmgInc,
  c4Pathfinder_plunging_dmgInc,
  c4Pathfinder_skill_dmgInc,
  c6Guidance_enemyDefIgn_,
  condA1GuidanceActive,
  condA1GuidanceActivePath,
  condA4NicoleGuidance,
  condA4NicoleGuidancePath,
  condC4Pathfinder,
  condC4PathfinderPath,
  condLockHomework,
  condLockHomeworkPath,
  condSkillGraceActive,
  condSkillGraceActivePath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  skillGraceActive_atk,
} = characterFormulas.Nicole

const ct = charTemplates(key)

const a1GuidanceActive_atkDisp = equal(
  condSkillGraceActive,
  'on',
  any(
    dm.passive1.atk,
    greaterEq(input.asc, 1, equal(condA1GuidanceActive, 'on', 1)),
    greaterEq(
      input.constellation,
      6,
      greaterEq(input.asc, 4, equal(condA4NicoleGuidance, 'on', 1))
    )
  )
)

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
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
          value: dm.charged.stam,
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shieldPyro, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condSkillGraceActivePath,
      value: condSkillGraceActive,
      teamBuff: true,
      name: ct.ch('skillCond'),
      states: {
        on: {
          fields: [
            {
              node: skillGraceActive_atk,
            },
            {
              node: c2GraceActive_atk,
            },
            {
              text: ct.chg('skill.skillParams.5'),
              value: dm.skill.graceDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('skill', {
      teamBuff: true,
      canShow: any(
        1,
        equal(condA1GuidanceActive, 'on', 1),
        equal(condA4NicoleGuidance, 'on', 1)
      ),
      fields: [
        {
          node: a4NicoleGuidanceActive_atk,
        },
        {
          node: infoMut(a1GuidanceActive_atkDisp, {
            path: 'atk',
            isTeamBuff: true,
          }),
        },
        ...Object.values(c2GuidanceActive_eleRes_obj).map((node) => ({
          node,
        })),
        {
          node: c6Guidance_enemyDefIgn_,
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: ct.ch('projectionExplain'),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.duration,
          unit: 's',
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
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1GuidanceActivePath,
      value: condA1GuidanceActive,
      canShow: equal(condSkillGraceActive, 'on', 1),
      teamBuff: true,
      name: ct.ch('guidanceCond'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('guidance'),
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4NicoleGuidancePath,
      value: condA4NicoleGuidance,
      canShow: equal(condSkillGraceActive, 'on', 1),
      teamBuff: true,
      name: ct.ch('nicoleGuidanceCond'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('nicoleGuidance'),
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
  ]),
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
            {
              node: infoMut(dmgFormulas.lockedPassive.projectionDmgInc, {
                name: ct.ch('projection_dmgInc'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: ct.ch('arcaneProjectionDmg'),
          value: ct.ch('projectionExplain'),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.headerTem('constellation2', {
      teamBuff: true,
      fields: [
        {
          text: ct.ch('graceEnhanced'),
        },
        {
          text: ct.ch('guidanceEnhanced'),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4PathfinderPath,
      value: condC4Pathfinder,
      teamBuff: true,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4Pathfinder_normal_dmgInc,
            },
            {
              node: c4Pathfinder_charged_dmgInc,
            },
            {
              node: c4Pathfinder_plunging_dmgInc,
            },
            {
              node: c4Pathfinder_skill_dmgInc,
            },
            {
              node: c4Pathfinder_burst_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: dm.constellation4.triggerQuota,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation4.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.headerTem('constellation6', {
      teamBuff: true,
      fields: [
        {
          text: ct.ch('guidanceEnhanced'),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
