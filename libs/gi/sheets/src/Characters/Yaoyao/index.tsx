import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  adeptalLegacy_dendro_res_,
  adeptalLegacy_moveSPD_,
  burstC5,
  c1Explode_dendro_dmg_disp,
  c4AfterSkillBurst_eleMas,
  condAdeptalLegacy,
  condAdeptalLegacyPath,
  condC1Explode,
  condC1ExplodePath,
  condC4AfterSkillBurst,
  condC4AfterSkillBurstPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Yaoyao

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 3 ? 0 : -1)}`),
          textSuffix: i === 2 || i === 3 ? `(${i - 1})` : '',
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
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.heal, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.throwDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.radishDuration,
          unit: 's',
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
          node: infoMut(dmgFormulas.burst.radish, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.radishHeal, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('burst', {
      path: condAdeptalLegacyPath,
      value: condAdeptalLegacy,
      name: ct.ch('inLegacy'),
      states: {
        on: {
          fields: [
            {
              node: adeptalLegacy_dendro_res_,
            },
            {
              node: adeptalLegacy_moveSPD_,
            },
            {
              text: ct.chg('burst.skillParams.4'),
              value: dm.burst.legacyDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.ch('megaDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: ct.ch('megaHeal'),
          }),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.heal, {
            name: stg('contHealing'),
          }),
        },
        {
          text: st('interval'),
          value: dm.passive2.cd,
          unit: 's',
        },
        {
          text: stg('duration'),
          value: dm.passive2.duration,
          unit: 's',
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1ExplodePath,
      value: condC1Explode,
      name: ct.ch('inExplosionAoE'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c1Explode_dendro_dmg_disp,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
            {
              text: st('stamRestored'),
              value: dm.constellation1.staminaRestore,
            },
            {
              text: stg('cd'),
              value: dm.constellation1.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4AfterSkillBurstPath,
      value: condC4AfterSkillBurst,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: c4AfterSkillBurst_eleMas,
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
