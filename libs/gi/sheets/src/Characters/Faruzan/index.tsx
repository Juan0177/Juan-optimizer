import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstBenefit_anemo_dmg_,
  burstC5,
  burstHit_anemo_enemyRes_,
  c6Benefit_anemo_critDMG_,
  condA4Active,
  condA4ActivePath,
  condBurstBenefit,
  condBurstBenefitPath,
  condBurstHit,
  condBurstHitPath,
  condC6Crit,
  condC6CritPath,
  data,
  datamine,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Faruzan

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: datamine.normal.hitArr.map((_, i) => ({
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
          node: infoMut(dmgFormulas.plunging['dmg'], {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['low'], {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['high'], {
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.vortexDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: datamine.skill.galeDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: datamine.skill.cd,
          unit: 's',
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
          text: ct.chg('burst.skillParams.5'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${datamine.burst.polyDuration}s + ${
                  datamine.constellation2.durationInc
                }s = ${
                  datamine.burst.polyDuration +
                  datamine.constellation2.durationInc
                }`
              : datamine.burst.polyDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: datamine.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: datamine.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      teamBuff: true,
      path: condBurstBenefitPath,
      value: condBurstBenefit,
      name: ct.ch('giftCondName'),
      states: {
        on: {
          fields: [
            {
              node: burstBenefit_anemo_dmg_,
            },
            {
              text: ct.chg('burst.skillParams.2'),
              value: datamine.burst.giftDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('burst', {
      teamBuff: true,
      path: condBurstHitPath,
      value: condBurstHit,
      name: ct.ch('baleCondName'),
      states: {
        on: {
          fields: [
            {
              node: burstHit_anemo_enemyRes_,
            },
            {
              text: ct.chg('burst.skillParams.4'),
              value: datamine.burst.riftDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      canShow: equal(condBurstBenefit, 'on', 1),
      teamBuff: true,
      path: condA4ActivePath,
      value: condA4Active,
      name: ct.ch('a4CondName'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.passive2.anemo_dmgInc,
            },
            {
              text: stg('cd'),
              value: datamine.passive2.cd,
              unit: 's',
              fixed: 1,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2DurationInc'),
          value: datamine.constellation2.durationInc,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation6', {
      teamBuff: true,
      canShow: equal(condBurstBenefit, 'on', 1),
      path: condC6CritPath,
      value: condC6Crit,
      name: ct.ch('giftCondName'),
      states: {
        on: {
          fields: [
            {
              node: c6Benefit_anemo_critDMG_,
            },
            {
              // Only show on Faruzan's page
              canShow: (data) => data.get(input.activeCharKey).value === key,
              text: ct.ch('c6Arrow'),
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
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
