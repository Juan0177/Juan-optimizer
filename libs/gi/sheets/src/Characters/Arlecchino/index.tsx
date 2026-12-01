import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_pyro_dmg_,
  autoC3,
  bondPercent,
  bondPercentArr,
  bond_normal_dmgInc,
  burstC5,
  c1_normal_dmgInc,
  c2AfterAbsorb_all_res_,
  c6AfterSkill_burst_critDMG_,
  c6AfterSkill_burst_critRate_,
  c6AfterSkill_normal_critDMG_,
  c6AfterSkill_normal_critRate_,
  c6BondPercent_dmgInc,
  condBondPercent,
  condBondPercentPath,
  condC2AfterAbsorb,
  condC2AfterAbsorbPath,
  condC6AfterSkill,
  condC6AfterSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Arlecchino

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + 1}`),
          multi: i === 3 ? 2 : undefined,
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
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.8'),
          value: dm.charged.stam,
        },
        {
          text: ct.chg('auto.skillParams.9'),
          value: dm.charged_dash_stam,
          unit: '/s',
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
      text: ct.chg('auto.fields.infusion'),
    },
    ct.condTem('auto', {
      path: condBondPercentPath,
      value: condBondPercent,
      name: st('bond.current'),
      states: objKeyMap(bondPercentArr, (percent) => ({
        name: `${percent}%`,
        fields: [
          {
            canShow: (data) => data.get(bondPercent).value >= 0.3,
            text: <ColorText color="pyro">{st('infusion.pyro')}</ColorText>,
          },
          {
            node: infoMut(bond_normal_dmgInc, { path: 'normal_dmgInc' }),
          },
        ],
      })),
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          node: c1_normal_dmgInc,
        },
      ],
    }),
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.spikeDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.finalDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sigilDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation6', {
      path: condC6AfterSkillPath,
      value: condC6AfterSkill,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: c6AfterSkill_normal_critRate_,
            },
            {
              node: c6AfterSkill_normal_critDMG_,
            },
            {
              node: c6AfterSkill_burst_critRate_,
            },
            {
              node: c6AfterSkill_burst_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation6.cd,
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
          node: infoMut(dmgFormulas.burst.burstDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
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
    ct.condTem('constellation6', {
      path: condBondPercentPath,
      value: condBondPercent,
      name: st('bond.current'),
      states: objKeyMap(bondPercentArr, (percent) => ({
        name: `${percent}%`,
        fields: [
          {
            node: c6BondPercent_dmgInc,
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    { fields: Object.values(dmgFormulas.passive2).map((node) => ({ node })) },
  ]),
  passive3: ct.talentTem('passive3', [{ fields: [{ node: a0_pyro_dmg_ }] }]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.bloodfireDmg, {
            name: ct.ch('bloodfireDmg'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation2.cd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2AfterAbsorbPath,
      value: condC2AfterAbsorb,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: Object.values(c2AfterAbsorb_all_res_).map((node) => ({
            node,
          })),
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
