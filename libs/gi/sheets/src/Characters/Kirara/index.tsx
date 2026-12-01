import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  burstC5,
  c6Ele_dmg_map,
  condC6AfterSkillBurst,
  condC6AfterSkillBurstPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  skillC3,
} = characterFormulas.Kirara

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
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.4'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.4'),
            textSuffix: '(2)',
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
          node: infoMut(dmgFormulas.skill.tailDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dendroShield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.maxShield, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.maxDendroShield, {
            name: st(`dmgAbsorption.max.${elementKey}`),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.parcelDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.parcelDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.strikeDmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          text: stg('cd'),
          value: `${dm.skill.cdMin}s ~ ${dm.skill.cdMax}`,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive1.dendroShield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
      ],
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: dmgFormulas.passive2.skill_dmg_,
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
          node: infoMut(dmgFormulas.burst.explosionDmg, {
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
          value: dm.burst.cost,
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [{ node: dmgFormulas.passive2.burst_dmg_ }],
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.extraCardamom, {
            name: ct.ch('extraCardamom'),
          }),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.dendroShield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
        {
          text: stg('duration'),
          value: dm.constellation2.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.constellation2.cd,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.dmg, {
            name: ct.ch('c4Dmg'),
          }),
        },
        { text: stg('cd'), value: dm.constellation4.cd, unit: 's' },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6AfterSkillBurst,
      path: condC6AfterSkillBurstPath,
      teamBuff: true,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: Object.values(c6Ele_dmg_map).map((node) => ({ node })),
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
