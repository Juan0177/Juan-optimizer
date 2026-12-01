import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4Sandshade_shadow_dmgInc,
  autoC3,
  burstC5,
  c2StacksArr,
  c2Stacks_electro_dmg_,
  c4Strike_eleMas,
  condA4Sandshade,
  condA4SandshadePath,
  condC2Stacks,
  condC2StacksPath,
  condC4Strike,
  condC4StrikePath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Sethos

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i >= 2 ? i - 1 : i}`),
          textSuffix: i >= 1 && i <= 2 ? `(${i})` : undefined,
        }),
      })),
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
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyAimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.shadow, {
            name: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.burst.dusk_dmgInc, {
            name: ct.chg('burst.skillParams.0'),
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
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.burst[`dusk_${i}`], {
          name: ct.chg(`auto.skillParams.${i >= 2 ? i - 1 : i}`),
          textSuffix: i >= 1 && i <= 2 ? `(${i})` : undefined,
        }),
      })),
    },
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4Sandshade,
      path: condA4SandshadePath,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a4Sandshade_shadow_dmgInc, {
                name: ct.ch('shadow_dmgInc'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2Stacks,
      path: condC2StacksPath,
      name: st('stacks'),
      states: objKeyMap(c2StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c2Stacks_electro_dmg_,
          },
          {
            text: stg('duration'),
            value: dm.constellation2.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4Strike,
      path: condC4StrikePath,
      teamBuff: true,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4Strike_eleMas,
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
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
