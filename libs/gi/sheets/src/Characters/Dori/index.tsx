import { ColorText } from '@genshin-optimizer/common/ui'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input, subscript } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstC3,
  c4BelowEner_enerRech_disp,
  c4BelowHp_incHeal_disp,
  condC4BelowEner,
  condC4BelowEnerPath,
  condC4BelowHp,
  condC4BelowHpPath,
  condC6AfterSkill,
  condC6AfterSkillPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  skillC5,
} = characterFormulas.Dori

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 1 ? i - 1 : i}`),
          textSuffix: i >= 1 && i < 3 ? `(${i})` : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.spinningDmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
          value: dm.charged.stamina,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.shotDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.roundDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.energyRegen, {
            name: stg('energyRegen'),
          }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6AfterSkillPath,
      value: condC6AfterSkill,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              text: (
                <ColorText color={elementKey}>
                  {st(`infusion.${elementKey}`)}
                </ColorText>
              ),
            },
            {
              text: stg('duration'),
              value: dm.constellation6.infusionDuration,
              unit: 's',
            },
            {
              node: infoMut(dmgFormulas.constellation6.heal, {
                name: stg('hpRegenPerHit'),
              }),
            },
            {
              text: stg('cd'),
              value: dm.constellation6.cd,
              unit: 's',
              fixed: 1,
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
          node: infoMut(dmgFormulas.burst.connectorDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('energyRegen'),
          value: (data) =>
            data.get(subscript(input.total.burstIndex, dm.burst.energyRegen))
              .value,
          fixed: 1,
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
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, {
            name: ct.ch('c2DmgKey'),
          }),
        },
      ],
    }),
    ct.condTem('constellation4', {
      teamBuff: true,
      states: {
        belowHp: {
          path: condC4BelowHpPath,
          value: condC4BelowHp,
          name: ct.ch('c4ConnectedBelowHp'),
          fields: [
            {
              node: c4BelowHp_incHeal_disp,
            },
          ],
        },
        belowEner: {
          path: condC4BelowEnerPath,
          value: condC4BelowEner,
          name: ct.ch('c4ConnectedBelowEner'),
          fields: [
            {
              node: c4BelowEner_enerRech_disp,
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
