import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  atkIncRatio,
  condC6,
  condC6Path,
  condSkillTenguAmbush,
  condSkillTenguAmbushPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.KujouSara

const ct = charTemplates(key)
const skillTenguAmbush_disp = equal(
  'TenguJuuraiAmbush',
  condSkillTenguAmbush,
  prod(input.base.atk, atkIncRatio),
  { path: 'atk', isTeamBuff: true }
)
const c6ElectroCritDmg_disp = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillTenguAmbush,
    'TenguJuuraiAmbush',
    equal('c6', condC6, percent(dm.constellation6.atkInc))
  )
)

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
          node: infoMut(dmgFormulas.charged.fullyAimed, {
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkillTenguAmbush,
      path: condSkillTenguAmbushPath,
      name: ct.ch('skill.ambush'),
      teamBuff: true,
      states: {
        TenguJuuraiAmbush: {
          fields: [
            {
              node: skillTenguAmbush_disp,
            },
            {
              text: ct.chg('skill.skillParams.2'),
              value: dm.skill.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      canShow: equal(condSkillTenguAmbush, 'TenguJuuraiAmbush', 1),
      fields: [
        {
          node: dmgFormulas.passive2.energyRegen,
        },
      ],
    }),
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      teamBuff: true,
      canShow: equal(condSkillTenguAmbush, 'TenguJuuraiAmbush', 1),
      name: ct.ch('c6.electroCritDmg'),
      states: {
        c6: {
          fields: [
            {
              node: c6ElectroCritDmg_disp,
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
          node: infoMut(dmgFormulas.burst.titanbreaker, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.stormcluster, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.enerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, {
            name: st('dmg'),
          }),
        },
      ],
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
