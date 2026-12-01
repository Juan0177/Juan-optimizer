import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a4_eleMasDisp,
  burstC5,
  c1_atkSpd_,
  c6_skill_critDMG_,
  c6_skill_critRate_,
  condDeclensionStacks,
  condDeclensionStacksPath,
  condSkillHit,
  condSkillHitPath,
  condTakeField,
  condTakeFieldPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  stacksArr,
  totalStacks_dmg_,
} = characterFormulas.ShikanoinHeizou

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 2 ? (i < 6 ? 3 : 4) : i}`),
          textSuffix: i > 2 && i < 6 ? `(${i - 2})` : undefined,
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
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condDeclensionStacksPath,
      value: condDeclensionStacks,
      name: ct.chg('skill.description.6'),
      states: Object.fromEntries(
        stacksArr.map((stacks) => [
          stacks,
          {
            name: st('stack', { count: stacks }),
            fields: [
              {
                node: infoMut(totalStacks_dmg_, {
                  name: st('bonusScaling.skill_'),
                  unit: '%',
                }),
              },
              {
                canShow: (data) => data.get(condDeclensionStacks).value === '4',
                text: st('aoeInc'),
              },
              {
                text: ct.chg('skill.skillParams.3'),
                value: dm.skill.declension_duration,
                unit: 's',
              },
            ],
          },
        ])
      ),
    }),
    ct.condTem('passive2', {
      path: condSkillHitPath,
      value: condSkillHit,
      name: st('hitOp.skill'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a4_eleMasDisp,
            },
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      canShow: unequal(condDeclensionStacks, undefined, 1),
      fields: [
        {
          node: c6_skill_critRate_,
        },
        {
          node: c6_skill_critDMG_,
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.slugger_dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        ...absorbableEle.map((ele) => ({
          node: infoMut(
            dmgFormulas.burst[
              `${ele}_iris_dmg` as keyof typeof dmgFormulas.burst
            ],
            {
              name: ct.chg('burst.skillParams.1'),
            }
          ),
        })),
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
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem(
    'passive3' /* TODO: after non-stacking buffs, [{ fields: [{ node: staminaSprintDec_ }] }]*/
  ),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condTakeFieldPath,
      value: condTakeField,
      name: ct.ch('takingField'),
      states: {
        on: {
          fields: [
            {
              node: c1_atkSpd_,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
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
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
