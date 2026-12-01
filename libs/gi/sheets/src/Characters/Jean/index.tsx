import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  anemo_enemyRes_,
  atkSPD_,
  condC1,
  condC1Path,
  condC2,
  condC2Path,
  condC4,
  condC4Path,
  condC6,
  condC6Path,
  data,
  dm,
  dmgFormulas,
  dmgRed_disp,
  key,
  moveSPD_,
  nodeC3,
  nodeC5,
  skill_dmg_,
} = characterFormulas.Jean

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
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stamina,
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: `${dm.skill.stamina}`,
          unit: '/s',
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: `${dm.skill.duration}`,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: `${dm.skill.cd}`,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: ct.ch('c1CondName'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('c1PullSpeed'),
            },
            {
              node: skill_dmg_,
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
          node: infoMut(dmgFormulas.burst.enterExitDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.regen, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.contRegen, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: stg('duration'),
          value: 11,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: `${dm.burst.cd}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: st('opponentsField'),
      states: {
        on: {
          fields: [
            {
              node: anemo_enemyRes_,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      teamBuff: true,
      name: st('activeCharField'),
      states: {
        on: {
          fields: [
            {
              node: dmgRed_disp,
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.a1Regen, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          text: stg('energyRegen'),
          value: dm.passive2.energyRegen,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      teamBuff: true,
      name: st('getElementalOrbParticle'),
      states: {
        on: {
          fields: [
            {
              node: atkSPD_,
            },
            {
              node: moveSPD_,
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
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
