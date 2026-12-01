import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1NsBurst_atk_,
  a4TimeSinceBurstArr,
  a4TimeSinceBurst_dmg_disp,
  burstC3,
  burstSpiritArr,
  c1GainSpirit_atk_,
  c2AnyForm_base_atk,
  c2FlameForm_burst_dmgInc,
  c2FlameForm_charged_dmgInc,
  c2FlameForm_normal_dmgInc,
  c2RingForm_enemyDefRed_,
  c4AfterBurst_dmg_disp,
  condA1NsBurst,
  condA1NsBurstPath,
  condA4TimeSinceBurst,
  condA4TimeSinceBurstPath,
  condBurstSpirit,
  condBurstSpiritPath,
  condC1GainSpirit,
  condC1GainSpiritPath,
  condC2FlameForm,
  condC2FlameFormPath,
  condC2RingForm,
  condC2RingFormPath,
  data,
  dm,
  dmgFormulas,
  flameCharged_dmgInc,
  flameNormal_dmgInc,
  key,
  skillC5,
  sunfell_dmgInc,
} = characterFormulas.Mavuika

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
          multi: i === 1 ? 2 : i === 2 ? 3 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.radianceDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.radianceInterval,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.normal1Dmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.normal2Dmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.normal3Dmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.normal4Dmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.normal5Dmg, {
            name: ct.chg('skill.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sprintDmg, {
            name: ct.chg('skill.skillParams.8'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.chargedCyclicDmg, {
            name: ct.chg('skill.skillParams.9'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.chargedFinalDmg, {
            name: ct.chg('skill.skillParams.10'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.plungeDmg, {
            name: ct.chg('skill.skillParams.11'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.12'),
          value: (data: UIData) =>
            data.get(input.constellation).value >= 1
              ? `${dm.skill.nsPointLimit} + ${dm.constellation1.extraNs} = ${
                  dm.skill.nsPointLimit + dm.constellation1.extraNs
                }`
              : dm.skill.nsPointLimit,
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
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.naToSpiritRatio,
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        // {
        //   text: ct.chg('burst.skillParams.7'),
        //   value: dm.burst.spiritLimit,
        // },
      ],
    },
    ct.condTem('burst', {
      path: condBurstSpiritPath,
      value: condBurstSpirit,
      teamBuff: true,
      name: ct.ch('burstCond'),
      states: objKeyMap(burstSpiritArr, (spirit) => ({
        name: st('stack', { count: spirit }),
        fields: [
          {
            node: sunfell_dmgInc,
          },
          {
            node: flameNormal_dmgInc,
          },
          {
            node: flameCharged_dmgInc,
          },
        ],
      })),
    }),
    ct.condTem('passive2', {
      path: condA4TimeSinceBurstPath,
      value: condA4TimeSinceBurst,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4TimeSinceBurstArr, (time) => ({
        name: st('seconds', { count: time }),
        fields: [
          {
            node: a4TimeSinceBurst_dmg_disp,
          },
        ],
      })),
    }),
    ct.headerTem('constellation4', {
      teamBuff: true,
      canShow: unequal(condA4TimeSinceBurst, undefined, 1),
      fields: [
        {
          node: c4AfterBurst_dmg_disp,
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1NsBurstPath,
      value: condA1NsBurst,
      name: st('nightsoul.partyBurst'),
      states: {
        on: {
          fields: [
            {
              node: a1NsBurst_atk_,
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
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1GainSpiritPath,
      value: condC1GainSpirit,
      name: ct.ch('c1Cond'),
      states: {
        on: {
          fields: [
            {
              node: c1GainSpirit_atk_,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        {
          node: c2AnyForm_base_atk,
        },
      ],
    },
    ct.condTem('constellation2', {
      path: condC2FlameFormPath,
      value: condC2FlameForm,
      teamBuff: true,
      name: ct.ch('c2FlameCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c2FlameForm_normal_dmgInc, {
                name: ct.ch('flameNormal_dmgInc'),
              }),
            },
            {
              node: infoMut(c2FlameForm_charged_dmgInc, {
                name: ct.ch('flameCharged_dmgInc'),
              }),
            },
            {
              node: c2FlameForm_burst_dmgInc,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      path: condC2RingFormPath,
      value: condC2RingForm,
      teamBuff: true,
      name: ct.ch('c2RingCond'),
      states: {
        on: {
          fields: [
            {
              canShow: (data) => data.get(input.constellation).value < 6,
              text: ct.ch('c2Exception'),
            },
            {
              node: c2RingForm_enemyDefRed_,
            },
          ],
        },
      },
    }),
  ]),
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
          node: infoMut(dmgFormulas.constellation6.flamestriderDmg, {
            name: ct.ch('flamestriderDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.ringDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.constellation6.ringInterval,
          unit: 's',
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
