import { ColorText } from '@genshin-optimizer/common/ui'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1ChargedDmg_,
  a1NormDmg_,
  afterApplySprintCryo,
  afterBurst,
  afterSprintInfusion,
  c6ChargedDmg_,
  condAfterApplySprint,
  condAfterApplySprintPath,
  condAfterBurst,
  condAfterBurstPath,
  condAfterSkillA1,
  condAfterSkillA1Path,
  condAfterSprint,
  condAfterSprintPath,
  condC6,
  condC6Path,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.KamisatoAyaka

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 3 ? 3 : undefined,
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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive1', {
      value: condAfterSkillA1,
      path: condAfterSkillA1Path,
      name: st('afterUse.skill'),
      states: {
        afterSkill: {
          fields: [
            {
              node: a1NormDmg_,
            },
            {
              node: a1ChargedDmg_,
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
              unit: 's',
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
          node: infoMut(dmgFormulas.burst.cutting, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.bloom, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('duration'),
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
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.bloom, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
      ],
    }),
    ct.condTem('constellation4', {
      teamBuff: true,
      value: condAfterBurst,
      path: condAfterBurstPath,
      name: ct.ch('dmgBySnowflake'),
      states: {
        c4: {
          fields: [
            {
              node: afterBurst,
            },
            {
              text: stg('duration'),
              value: '6s',
            },
          ],
        },
      },
    }),
  ]),

  sprint: ct.talentTem('sprint', [
    {
      fields: [
        {
          text: st('activationStam'),
          value: dm.sprint.active_stam,
        },
        {
          text: st('stamDrain'),
          value: dm.sprint.drain_stam,
          unit: '/s',
        },
      ],
    },
    ct.condTem('sprint', {
      value: condAfterSprint,
      path: condAfterSprintPath,
      name: st('afterSprint'),
      states: {
        afterSprint: {
          fields: [
            {
              canShow: (data) =>
                data.get(afterSprintInfusion).value === elementKey,
              text: <ColorText color="cryo">{st('infusion.cryo')}</ColorText>,
            },
            {
              text: stg('duration'),
              value: dm.sprint.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      value: condAfterApplySprint,
      path: condAfterApplySprintPath,
      name: ct.ch('afterSprintCryo'),
      states: {
        afterApplySprint: {
          fields: [
            {
              text: st('stamRestored'),
              value: dm.passive2.stamina,
            },
            {
              node: afterApplySprintCryo,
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

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: ct.ch('c6Active'),
      states: {
        c6: {
          fields: [
            {
              node: c6ChargedDmg_,
            },
            {
              text: stg('cd'),
              value: dm.constellation6.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
