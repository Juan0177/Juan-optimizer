import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condA1,
  condA1Path,
  condC6,
  condC6Path,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadiance,
  condLockStellarRadiancePath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA1MoveSpeed,
  nodeA1Stamina,
  nodeC2skillDmg_,
  nodeC3,
  nodeC5,
  nodeC6emDisp,
  nodeC6healing_Disp,
  nodeC6hp_,
  nodeC6stellarconduct_dmg_disp,
  nodeC6stellarswirl_dmg_disp,
  nodeC6superconduct_dmg_disp,
  nodeC6swirl_dmg_disp,
} = characterFormulas.Diona

const lockRevelation = equal(condLockRevelation, 'on', 1)

const ct = charTemplates(key, lockRevelation)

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
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.pressShield, {
            name: ct.ch('pressShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.pressCryoShield, {
            name: ct.ch('pressCryoShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdShield, {
            name: ct.ch('holdShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdCryoShield, {
            name: ct.ch('holdCryoShield'),
          }),
        },
        {
          text: ct.ch('skillDuration'),
          value: (data) =>
            dm.skill.duration[data.get(input.total.skillIndex).value],
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cdPress,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.cdHold,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive1', {
      teamBuff: true,
      value: condA1,
      path: condA1Path,
      name: ct.ch('a1shielded'),
      states: {
        on: {
          fields: [
            {
              node: nodeA1MoveSpeed,
            },
            {
              node: nodeA1Stamina,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: nodeC2skillDmg_,
        },
        {
          text: st('dmgAbsorption.increase'),
          value: dm.constellation2.icyPawShield_ * 100,
          unit: '%',
        },
      ],
    }),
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
          node: infoMut(dmgFormulas.burst.fieldDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.healDot, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cd,
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('constellation6', {
      teamBuff: true,
      value: condC6,
      path: condC6Path,
      name: st('activeCharField'),
      states: {
        lower: {
          name: st('lessEqPercentHP', { percent: 50 }),
          fields: [
            {
              node: nodeC6healing_Disp,
            },
            {
              node: nodeC6superconduct_dmg_disp,
            },
            {
              node: nodeC6stellarconduct_dmg_disp,
            },
            {
              node: nodeC6swirl_dmg_disp,
            },
            {
              node: nodeC6stellarswirl_dmg_disp,
            },
          ],
        },
        higher: {
          name: st('greaterPercentHP', { percent: 50 }),
          fields: [
            {
              node: nodeC6emDisp,
            },
            {
              node: nodeC6superconduct_dmg_disp,
            },
            {
              node: nodeC6stellarconduct_dmg_disp,
            },
            {
              node: nodeC6swirl_dmg_disp,
            },
            {
              node: nodeC6stellarswirl_dmg_disp,
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockRevelationPath,
      value: condLockRevelation,
      teamBuff: true,
      name: st('revelation.done'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockStellarRadiancePath,
      value: condLockStellarRadiance,
      teamBuff: true,
      canShow: lockRevelation,
      name: st('elementalReaction.stellar.radiance'),
      states: {
        on: {
          name: st('elementalReaction.polestar.inside'),
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
        ss: {
          name: st('elementalReaction.stellarswirl'),
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSs'),
            },
            {
              text: stg('duration'),
              value: 8,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.pressShield, {
            name: ct.ch('pressShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.pressCryoShield, {
            name: ct.ch('pressCryoShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.holdShield, {
            name: ct.ch('holdShield'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.holdCryoShield, {
            name: ct.ch('holdCryoShield'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.constellation2.coopShieldDuration_,
          unit: 's',
        },
      ],
    },
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: nodeC6hp_,
        },
      ],
    },
  ]),
}

export default new CharacterSheet(sheet, data)
