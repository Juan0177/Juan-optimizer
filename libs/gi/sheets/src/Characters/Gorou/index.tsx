import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterBurst_def_,
  burstC5,
  c6_geo_critDMG_,
  condAfterBurst,
  condAfterBurstPath,
  condAfterSkillBurst,
  condAfterSkillBurstPath,
  condInField,
  condInFieldPath,
  data,
  dm,
  dmgFormulas,
  key,
  p2_burst_dmgInc,
  p2_skill_dmgInc,
  skill1_defDisp,
  skill3_geo_dmg_Disp,
  skillC3,
} = characterFormulas.Gorou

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fully, {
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
          text: stg('duration'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condInField,
      path: condInFieldPath,
      name: st('activeCharField'),
      teamBuff: true,
      states: {
        inField: {
          fields: [
            {
              node: skill1_defDisp,
            },
            {
              canShow: (data) => data.get(tally['geo']).value >= 2,
              text: st('incInterRes'),
            },
            {
              node: skill3_geo_dmg_Disp,
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: p2_skill_dmgInc,
        },
      ],
    }),
    ct.headerTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal, {
            name: stg('healing'),
          }),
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
          node: infoMut(dmgFormulas.burst.crystalCollapse, {
            name: ct.chg('burst.skillParams.1'),
          }),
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
    ct.condTem('passive1', {
      value: condAfterBurst,
      path: condAfterBurstPath,
      name: st('afterUse.burst'),
      teamBuff: true,
      states: {
        afterBurst: {
          fields: [
            {
              node: afterBurst_def_,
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
    ct.headerTem('passive2', {
      fields: [
        {
          node: p2_burst_dmgInc,
        },
      ],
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
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condAfterSkillBurst,
      path: condAfterSkillBurstPath,
      name: st('afterUse.skillOrBurst'),
      teamBuff: true,
      states: {
        afterSkillBurst: {
          fields: [
            {
              node: c6_geo_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
