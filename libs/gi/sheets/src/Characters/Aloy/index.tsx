import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input, subscript } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  atk_,
  condA1,
  condA1Path,
  condA4,
  condA4Path,
  condCoil,
  condCoilPath,
  cryo_dmg_,
  data,
  dm,
  dmgFormulas,
  key,
  normal_dmg_,
  teamAtk_disp,
} = characterFormulas.Aloy

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i === 0 ? 0 : -1)}`),
          textSuffix: i === 0 ? '(1)' : i === 1 ? '(2)' : '',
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
          node: infoMut(dmgFormulas.skill.freezeBombDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.chillWaterBomblets, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(
            subscript(input.total.skillIndex, dm.skill.atkDecrease),
            {
              name: ct.chg('skill.skillParams.2'),
              unit: '%',
            }
          ),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: `${dm.skill.atkDecreaseDuration}`,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: `${dm.skill.cd}`,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condCoil,
      path: condCoilPath,
      name: ct.ch('skill.coil'),
      states: {
        ...Object.fromEntries(
          range(1, 3).map((i) => [
            `coil${i}`,
            {
              name: st('stack', { count: i }),
              fields: [
                {
                  node: normal_dmg_,
                },
              ],
            },
          ])
        ),
        rush: {
          name: ct.ch('skill.rush'),
          fields: [
            {
              node: normal_dmg_,
            },
            {
              text: ct.ch('normCryoInfus'),
            },
            {
              text: ct.chg('skill.skillParams.6'),
              value: dm.skill.rushingDuration,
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.enerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1,
      path: condA1Path,
      teamBuff: true,
      name: ct.ch('a1CondName'),
      states: {
        on: {
          fields: [
            {
              node: teamAtk_disp,
            },
            {
              node: atk_,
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
      value: condA4,
      path: condA4Path,
      canShow: equal('rush', condCoil, 1),
      name: ct.ch('skill.rushState'),
      states: Object.fromEntries(
        range(1, 10).map((i) => [
          i,
          {
            name: st('seconds', { count: i }),
            fields: [{ node: cryo_dmg_ }],
          },
        ])
      ),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3'),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5'),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
