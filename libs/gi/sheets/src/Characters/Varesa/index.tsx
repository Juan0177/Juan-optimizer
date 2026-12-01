import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Rainbow_fpImpact_dmgInc,
  a1Rainbow_impact_dmgInc,
  a4NsBurst_arr,
  a4NsBurst_atk_,
  autoC5,
  burstC3,
  c4Diligent_impact_dmgInc,
  c4FpApex_burst_dmg_,
  c4FpApex_volcano_dmg_,
  c6_burst_critDMG_,
  c6_burst_critRate_,
  c6_plunging_critDMG_,
  c6_plunging_critRate_,
  condA1Rainbow,
  condA1RainbowPath,
  condA4NsBurst,
  condA4NsBurstPath,
  condC4Diligent,
  condC4DiligentPath,
  condC4FpApex,
  condC4FpApexPath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Varesa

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
    {
      text: ct.chg('auto.fields.fieryPassion'),
    },
    {
      text: ct.chg('auto.fields.fpNormal'),
    },
    {
      fields: dm.fp.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[`fp${i}`], {
          name: ct.chg(`auto.skillParams.${i + 7}`),
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.fpCharged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.fpDmg, {
            name: ct.chg('auto.skillParams.10'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.11'),
          value: dm.fp.charged.stam,
        },
      ],
    },
    {
      text: ct.chg('auto.fields.fpPlunging'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.plunging.fpdmg, {
            name: ct.chg('auto.skillParams.12'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.fplow, {
            name: ct.ch('fpLow'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.fphigh, {
            name: ct.ch('fpHigh'),
          }),
        },
      ],
    },
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.rushDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.fpRushDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.nsLimit,
        },
        {
          text: stg('cd'),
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
          node: infoMut(dmgFormulas.burst.kickDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.fpKickDmg, {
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
        {
          node: infoMut(dmgFormulas.burst.volcanoDmg, {
            name: ct.chg('burst.skillParams.4'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.volcanoCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1RainbowPath,
      value: condA1Rainbow,
      name: ct.ch('a1RainbowCond'),
      states: {
        on: {
          fields: [
            {
              node: a1Rainbow_impact_dmgInc,
            },
            {
              node: a1Rainbow_fpImpact_dmgInc,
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
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4NsBurstPath,
      value: condA4NsBurst,
      name: st('nightsoul.partyBurst'),
      states: objKeyMap(a4NsBurst_arr, (stacks) => ({
        name: st('stack', { count: stacks }),
        fields: [
          {
            node: a4NsBurst_atk_,
          },
          {
            text: stg('duration'),
            value: dm.passive2.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: ct.ch('c1Text'),
        },
        {
          text: ct.ch('c1Effect'),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4DiligentPath,
      value: condC4Diligent,
      name: ct.ch('c4DiligentCond'),
      states: {
        on: {
          fields: [
            {
              node: c4Diligent_impact_dmgInc,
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
    ct.condTem('constellation4', {
      path: condC4FpApexPath,
      value: condC4FpApex,
      name: ct.ch('c4FpApexCond'),
      states: {
        on: {
          fields: [
            {
              node: c4FpApex_burst_dmg_,
            },
            {
              node: infoMut(c4FpApex_volcano_dmg_, {
                name: ct.ch('volcanoDmg_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: autoC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: c6_plunging_critRate_,
        },
        { node: c6_plunging_critDMG_ },
        { node: c6_burst_critRate_ },
        { node: c6_burst_critDMG_ },
      ],
    },
  ]),
}
export default new CharacterSheet(sheet, data)
