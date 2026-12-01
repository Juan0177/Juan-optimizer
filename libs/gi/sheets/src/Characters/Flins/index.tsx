import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_base_lc_dmg_,
  a1_lunarcharged_dmg_,
  a4_eleMas,
  burstC3,
  c2_electro_enemyRes_,
  c4_atk_,
  c4_eleMas,
  c6_lunarcharged_specialDmg_,
  c6_team_lunarcharged_specialDmg_,
  condC2AfterElectro,
  condC2AfterElectroPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Flins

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
          multi: i === 3 ? 2 : undefined,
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
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.na1, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.na2, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.na3, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.na4, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.na5, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.ca, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.spearDmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: dm.skill.spearstormCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.8'),
          value: dm.skill.flameDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.9'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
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
          node: infoMut(dmgFormulas.burst.middleLunarDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.finalLunarDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: stg('energyCost'),
          value: dm.burst.enerCost,
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.burst.thunderDmg, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.thunderAddlDmg, {
            name: ct.chg('burst.skillParams.6'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.7'),
          value: dm.burst.thunderEnerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      canShow: greaterEq(tally.moonsign, 2, 1),
      fields: [
        {
          node: a1_lunarcharged_dmg_,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: a4_eleMas,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.fieldsTem('passive3', {
      fields: [
        {
          node: a0_base_lc_dmg_,
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2AfterElectroPath,
      value: condC2AfterElectro,
      teamBuff: true,
      canShow: greaterEq(tally.moonsign, 2, 1),
      name: st('hitOp.electro'),
      states: {
        on: {
          fields: [
            {
              node: c2_electro_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.resDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: c4_atk_,
        },
        {
          node: c4_eleMas,
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      teamBuff: true,
      fields: [
        {
          node: c6_lunarcharged_specialDmg_,
        },
        {
          node: c6_team_lunarcharged_specialDmg_,
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
