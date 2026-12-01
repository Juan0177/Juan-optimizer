import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4_cryo_dmg_,
  a4_heal_,
  burstC3,
  c2HitArr,
  c2Hit_atk_,
  c4Marked_burst_dmg_,
  condC2Hit,
  condC2HitPath,
  condC4Marked,
  condC4MarkedPath,
  data,
  dm,
  dmgFormulas,
  key,
  numNonFontainians,
  numOtherFontainians,
  skillC5,
} = characterFormulas.Charlotte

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
      text: ct.chg('auto.fields.arkhe'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.thornDmg, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.8'),
          value: dm.charged.thornInterval,
          unit: 's',
        },
      ],
    },
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.photoPressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.photoHoldDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.snapMarkDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.snapMarkInterval,
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.snapMarkDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.focusMarkDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.focusMarkInterval,
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: dm.skill.focusMarkDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.9'),
          value: dm.skill.finisherCd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation2', {
      value: condC2Hit,
      path: condC2HitPath,
      name: ct.ch('c2Cond'),
      states: objKeyMap(c2HitArr, (hit) => ({
        name: st('opponents', { count: hit }),
        fields: [
          { node: c2Hit_atk_ },
          {
            text: stg('duration'),
            value: dm.constellation2.duration,
            unit: 's',
          },
        ],
      })),
    }),
    ct.condTem('constellation4', {
      value: condC4Marked,
      path: condC4MarkedPath,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4Marked_burst_dmg_,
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
          node: infoMut(dmgFormulas.burst.castHeal, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.kameraHeal, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.kameraDmg, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.4'),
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
          node: infoMut(dmgFormulas.constellation1.heal, {
            name: stg('healing'),
          }),
        },
        {
          text: st('interval'),
          value: dm.constellation1.healInterval,
          unit: 's',
        },
        {
          text: stg('duration'),
          value: dm.constellation1.duration,
          unit: 's',
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    {
      fields: [
        {
          canShow: (data) => data.get(numOtherFontainians).value > 0,
          node: a4_heal_,
        },
        {
          canShow: (data) => data.get(numNonFontainians).value > 0,
          node: a4_cryo_dmg_,
        },
      ],
    },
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
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: stg('healing'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation6.cd,
          unit: 's',
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
