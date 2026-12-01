import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0Precision_stellarconduct_dmg_disp,
  burstC5,
  c6Precision_eleMasDisp,
  condA0StellarRadianceSc,
  condA0StellarRadianceScPath,
  condSkillPrecision,
  condSkillPrecisionPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  skillPrecision_atk_disp,
} = characterFormulas.Alyosha

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 2 ? i - 1 : i}`),
          textSuffix: i === 2 || i === 3 ? `(${i - 1})` : undefined,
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
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.markDuration,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condSkillPrecisionPath,
      value: condSkillPrecision,
      name: ct.ch('skillCond'),
      teamBuff: true,
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value >= 6 ? range(1, 2) : range(1, 1),
          (stack) => ({
            name: st('stack', { count: stack }),
            fields: [{ node: skillPrecision_atk_disp }],
          })
        ),
    }),
    ct.headerTem('passive3', {
      teamBuff: true,
      canShow: greaterEq(a0Precision_stellarconduct_dmg_disp, 0.01, 1),
      fields: [{ node: a0Precision_stellarconduct_dmg_disp }],
    }),
    ct.headerTem('constellation6', {
      teamBuff: true,
      canShow: greaterEq(c6Precision_eleMasDisp, 0.01, 1),
      fields: [{ node: c6Precision_eleMasDisp }],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.fieldDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.tugarinDmg, {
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
  ]),

  passive1: ct.talentTem('passive1', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
        },
      ],
    },
  ]),
  passive2: ct.talentTem('passive2', [
    {
      fields: [
        {
          node: dmgFormulas.passive2.a4_skill_dmg_,
        },
        {
          node: dmgFormulas.passive2.a4_burst_dmg_,
        },
      ],
    },
  ]),
  passive3: ct.talentTem('passive3', [
    ct.condTem('passive3', {
      path: condA0StellarRadianceScPath,
      value: condA0StellarRadianceSc,
      name: st('elementalReaction.polestar.inside'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal, {
            name: stg('healing'),
          }),
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
