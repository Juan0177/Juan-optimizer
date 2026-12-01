import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  atk,
  condA1,
  condA1Path,
  condA4,
  condA4Path,
  condAfterlife,
  condAfterlifePath,
  condC4,
  condC4Path,
  condC6,
  condC6Path,
  critRateTeam_1Disp,
  critRateTeam_2Disp,
  critRate_,
  data,
  dm,
  dmgFormulas,
  ele_res_s,
  key,
  nodeC3,
  nodeC5,
  pyro_dmg_,
} = characterFormulas.HuTao

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 5 ? 0 : -1)}`),
          textSuffix: i === 4 ? '(1)' : i === 5 ? '(2)' : '',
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
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.7'),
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
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.bloodBlossomDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condAfterlife,
      path: condAfterlifePath,
      name: ct.ch('paramita.enter'),
      states: {
        on: {
          fields: [
            {
              text: ct.chg('skill.skillParams.0'),
              value: dm.skill.activationCost * 100, // Convert to percentage
              unit: st('percentCurrentHP'),
            },
            {
              node: atk,
            },
            {
              text: st('infusion.pyro'),
              variant: 'pyro',
            },
            {
              text: st('incInterRes'),
            },
            {
              text: ct.chg('skill.skillParams.4'),
              value: dm.skill.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: dmgFormulas.constellation2.skill_dmgInc,
        },
      ],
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
          node: infoMut(dmgFormulas.burst.lowHpDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.regen, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.lowHpRegen, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('constellation2.applyBloodBlossom'),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1,
      path: condA1Path,
      teamBuff: true,
      name: ct.ch('paramita.end'),
      states: {
        on: {
          fields: [
            {
              node: critRateTeam_1Disp,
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
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4,
      path: condA4Path,
      name: st('lessEqPercentHP', { percent: dm.passive2.minHp * 100 }),
      states: {
        on: {
          fields: [
            {
              node: pyro_dmg_,
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: ct.ch('constellation4.condName'),
      states: {
        on: {
          fields: [
            {
              node: critRateTeam_2Disp,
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
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: ct.ch('constellation6.condName'),
      states: {
        on: {
          fields: [
            ...allElementWithPhyKeys.map((ele) => ({ node: ele_res_s[ele] })),
            {
              node: critRate_,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: 60,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
