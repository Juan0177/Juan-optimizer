import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input, percent, prod } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4HpState_cloudstrider_dmg_,
  a4HpState_incHeal_,
  burstC5,
  c2Overheal_atk_,
  c6_cloudstrider_critDMG_,
  c6_cloudstrider_critRate_,
  condA4HpState,
  condA4HpStatePath,
  condC2Overheal,
  condC2OverhealPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Gaming

const ct = charTemplates(key)

const skillHpCost = prod(percent(dm.skill.hpCost), input.total.hp)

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
          node: infoMut(dmgFormulas.charged.cyclicDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stam,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.duration,
          unit: 's',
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
          node: infoMut(dmgFormulas.skill.cloudstriderDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(skillHpCost, { name: ct.chg('skill.skillParams.1') }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(c6_cloudstrider_critRate_, {
            name: ct.ch('cloudstrider_critRate_'),
          }),
        },
        {
          node: infoMut(c6_cloudstrider_critDMG_, {
            name: ct.ch('cloudstrider_critDMG_'),
          }),
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.smashDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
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
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4HpState,
      path: condA4HpStatePath,
      name: st('percentCurrentHP'),
      states: {
        below: {
          name: st('lessPercentHP', { percent: dm.passive2.threshold * 100 }),
          fields: [
            {
              node: a4HpState_incHeal_,
            },
          ],
        },
        above: {
          name: st('greaterEqPercentHP', {
            percent: dm.passive2.threshold * 100,
          }),
          fields: [
            {
              node: infoMut(a4HpState_cloudstrider_dmg_, {
                name: ct.ch('cloudstrider_dmg_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.heal, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2OverhealPath,
      value: condC2Overheal,
      name: st('afterOverflow'),
      states: {
        on: {
          fields: [
            {
              node: c2Overheal_atk_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
