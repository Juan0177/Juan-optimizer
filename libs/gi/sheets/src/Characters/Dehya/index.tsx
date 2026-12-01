import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input, subscript } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  burstC3,
  c1_burst_dmgInc,
  c1_hp_,
  c1_skill_dmgInc,
  c2InField_field_dmg_,
  c6CritStacksArr,
  c6CritStacks_burst_critDMG_,
  c6_burst_critRate_,
  condC2InField,
  condC2InFieldPath,
  condC6CritStacks,
  condC6CritStacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Dehya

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
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.spin, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.final, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: `${dm.charged.stamina}/s`,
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
          node: infoMut(dmgFormulas.skill.indomitableDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.rangingDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.fieldDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(
            subscript(input.total.skillIndex, dm.skill.mitigation),
            {
              name: ct.chg('skill.skillParams.3'),
              unit: '%',
            }
          ),
        },
        {
          node: infoMut(dmgFormulas.skill.redmaneMax, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.fieldDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          node: c1_skill_dmgInc,
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2InFieldPath,
      value: condC2InField,
      name: ct.ch('inFieldAndTakeDmg'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c2InField_field_dmg_, {
                name: ct.ch('field_dmg_'),
              }),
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
          node: infoMut(dmgFormulas.burst.fistDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.driveDmg, {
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
    ct.headerTem('constellation1', {
      fields: [
        {
          node: c1_burst_dmgInc,
        },
      ],
    }),
    ct.headerTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal, {
            name: stg('hpRegenPerHit'),
          }),
        },
        {
          text: st('enerRegenPerHit'),
          value: dm.c4.energyRestore,
        },
        {
          text: stg('cd'),
          value: dm.c4.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: c6_burst_critRate_,
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6CritStacksPath,
      value: condC6CritStacks,
      name: ct.ch('critHitDuringBurst'),
      states: objKeyMap(c6CritStacksArr, (stack) => ({
        name: st('hits', { count: stack }),
        fields: [
          {
            node: c6CritStacks_burst_critDMG_,
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.initialHeal, {
            name: ct.ch('initialHeal'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive2.dotHeal, {
            name: ct.ch('dotHeal'),
          }),
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [{ node: c1_hp_ }],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
