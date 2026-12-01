import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  all_dmg_,
  condA1,
  condA1Path,
  condA4,
  condA4Path,
  condC1,
  condC1Path,
  condC4,
  condC4Path,
  cryo_dmg_disp,
  cryo_enemyRes_,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Ganyu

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.frostflake, {
            name: ct.chg('auto.skillParams.8'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.frostflakeBloom, {
            name: ct.chg('auto.skillParams.9'),
          }),
        },
      ],
    },
    ct.condTem('passive1', {
      value: condA1,
      path: condA1Path,
      name: ct.ch('a1.condName'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('a1.critRateInc'),
              value: dm.passive1.critRateInc * 100,
              unit: '%',
            },
            {
              text: stg('duration'),
              value: `${dm.passive1.duration}s`,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: ct.ch('c1.condName'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: cryo_enemyRes_,
            },
            {
              text: stg('duration'),
              value: `${dm.constellation1.duration}s`,
            },
          ],
        },
      },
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
          node: infoMut(dmgFormulas.skill.inheritedHp, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: `${dm.skill.duration}s`,
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: `${dm.skill.cd}s`,
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 2,
          text: st('charges'),
          value: 2,
        },
      ],
    },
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
          text: ct.chg('burst.skillParams.1'),
          value: `${dm.burst.duration}s`,
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: `${dm.burst.cd}s`,
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
    ct.condTem('passive2', {
      value: condA4,
      path: condA4Path,
      teamBuff: true,
      name: st('activeCharField'),
      states: {
        on: {
          fields: [
            {
              node: cryo_dmg_disp,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: st('opponentsField'),
      states: Object.fromEntries(
        range(1, 5).map((i) => [
          i,
          {
            name: st('seconds', { count: (i - 1) * 3 }),
            fields: [
              { node: all_dmg_ },
              { text: ct.ch('c4.lingerDuration'), value: 3, unit: 's' },
            ],
          },
        ])
      ),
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
          text: st('addlCharges'),
          value: 1,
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
