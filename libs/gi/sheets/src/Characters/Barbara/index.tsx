import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condC2,
  condC2Path,
  condSkill,
  condSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Barbara

const ct = charTemplates(key)
const nodeA1Display = greaterEq(
  input.asc,
  1,
  equal(condSkill, 'on', dm.passive1.stam)
)
const nodeC2Display = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', dm.constellation2.hydro_dmg_)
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
          node: infoMut(dmgFormulas.skill.regen, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.cregen, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.skill.cd}s - ${dm.constellation2.cdDec * 100}%`
              : `${dm.skill.cd}s`,
        },
      ],
    },
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.regen, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.cd,
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.enerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      teamBuff: true,
      value: condSkill,
      path: condSkillPath,
      name: ct.ch('passive1.cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(nodeA1Display, { path: 'staminaDec_' }),
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      teamBuff: true,
      value: condC2,
      path: condC2Path,
      name: ct.ch('constellation2.cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(nodeC2Display, { path: 'hydro_dmg_' }),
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
