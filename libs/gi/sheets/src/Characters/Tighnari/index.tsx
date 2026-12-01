import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1AfterWreath_eleMas,
  a4_burst_dmg_,
  a4_charged_dmg_,
  burstC3,
  c1_charged_critRate_,
  c2EnemyField_dendro_dmg_,
  c4_eleMas,
  condA1AfterWreath,
  condA1AfterWreathPath,
  condC2EnemyField,
  condC2EnemyFieldPath,
  condC4,
  condC4Path,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Tighnari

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
          multi: i === 2 ? 2 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.wreath, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.cluster, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
      ],
    },
    ct.condTem('passive1', {
      path: condA1AfterWreathPath,
      value: condA1AfterWreath,
      name: ct.ch('p1Cond'),
      states: {
        on: {
          fields: [
            {
              node: a1AfterWreath_eleMas,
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
    ct.headerTem('constellation1', {
      fields: [
        {
          node: c1_charged_critRate_,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6WreathRed'),
          value: dm.constellation6.chargeTimeRed,
          unit: 's',
          fixed: 1,
        },
        {
          node: infoMut(dmgFormulas.constellation6.cluster, {
            name: ct.ch('c6DmgKey'),
          }),
        },
      ],
    }),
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
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.fieldDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.penetratorDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation2', {
      path: condC2EnemyFieldPath,
      value: condC2EnemyField,
      name: st('opponentsField'),
      states: {
        on: {
          fields: [
            {
              node: c2EnemyField_dendro_dmg_,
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
          node: infoMut(dmgFormulas.burst.primaryDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.secondaryDmg, {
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
          value: dm.burst.energyCost,
        },
      ],
    },
    ct.condTem('constellation4', {
      path: condC4Path,
      value: condC4,
      teamBuff: true,
      name: '',
      states: {
        after: {
          name: st('afterUse.burst'),
          fields: [
            {
              node: c4_eleMas,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
        react: {
          name: ct.ch('c4ReactCond'),
          fields: [
            {
              node: c4_eleMas,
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
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: a4_charged_dmg_,
        },
        {
          node: a4_burst_dmg_,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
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
