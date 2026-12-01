import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterChiliDisp,
  afterGuobaHit,
  condAfterChili,
  condAfterChiliPath,
  condAfterGuobaHit,
  condAfterGuobaHitPath,
  condDuringPyronado,
  condDuringPyronadoPath,
  data,
  dm,
  dmgFormulas,
  duringPyronado,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Xiangling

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
          multi: i === 2 ? 2 : i === 3 ? 4 : undefined,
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
    ct.condTem('passive2', {
      value: condAfterChili,
      path: condAfterChiliPath,
      name: ct.ch('afterChili'),
      teamBuff: true,
      states: {
        afterChili: {
          fields: [
            {
              node: afterChiliDisp,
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
    ct.condTem('constellation1', {
      value: condAfterGuobaHit,
      path: condAfterGuobaHitPath,
      name: ct.ch('afterGuobaHit'),
      teamBuff: true,
      states: {
        afterGuobaHit: {
          fields: [
            {
              node: afterGuobaHit,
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
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg1, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dmg2, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dmg3, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dmgNado, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: stg('duration'),
          value: (data) =>
            data.get(input.constellation).value >= 4
              ? `${dm.burst.duration}s + ${
                  dm.burst.duration * dm.constellation4.durationInc
                }s = ${dm.burst.duration * (1 + dm.constellation4.durationInc)}`
              : dm.burst.duration,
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
    ct.headerTem('constellation4', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.burst.duration * dm.constellation4.durationInc,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation6', {
      value: condDuringPyronado,
      path: condDuringPyronadoPath,
      name: ct.ch('duringPyronado'),
      teamBuff: true,
      states: {
        duringPyronado: {
          fields: [
            {
              node: duringPyronado,
            },
            {
              text: ct.ch('c6Exception'),
              canShow: (data) =>
                data.get(input.constellation).value >= 6 &&
                data.get(condDuringPyronado).value === 'duringPyronado',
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
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          value: dm.constellation2.dmg,
          node: infoMut(dmgFormulas.constellation2.dmg, {
            name: ct.ch('explosionDMG'),
          }),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
