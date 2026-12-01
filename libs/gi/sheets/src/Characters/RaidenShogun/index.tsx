import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  infoMut,
  input,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  c4AtkBonusDisp,
  condC4,
  condC4Path,
  condInBurst,
  condInBurstPath,
  condResolveStack,
  condResolveStackPath,
  condSkillEye,
  condSkillEyePath,
  condSkillEyeTeam,
  condSkillEyeTeamPath,
  data,
  defIgn_,
  dm,
  dmgFormulas,
  energyCosts,
  key,
  nodeC3,
  nodeC5,
  resolveInfusedBonus_,
  resolveInitialBonus_,
  skillEyeTeamBurstDmgIncDisp,
  skillEye_,
} = characterFormulas.RaidenShogun

const ct = charTemplates(key)

const resolveStacks = [10, 20, 30, 40, 50, 60]

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 4 ? 0 : -1)}`),
          textSuffix: i === 3 ? '(1)' : i === 4 ? '(2)' : '',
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
          node: infoMut(dmgFormulas.skill.coorDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkillEye,
      path: condSkillEyePath,
      name: ct.ch('skill.eye'),
      states: {
        skillEye: {
          fields: [
            {
              node: skillEye_,
            },
          ],
        },
      },
    }),
    ct.condTem('skill', {
      value: condSkillEyeTeam,
      path: condSkillEyeTeamPath,
      teamBuff: true,
      name: ct.ch('skill.partyCost'),
      states: Object.fromEntries(
        energyCosts.map((c) => [
          c,
          {
            name: `${c}`,
            fields: [
              {
                node: skillEyeTeamBurstDmgIncDisp,
              },
            ],
          },
        ])
      ),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.ch('burst.burstDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit1, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit2, {
            name: ct.chg('burst.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit3, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit41, {
            name: ct.chg('burst.skillParams.6'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit42, {
            name: ct.chg('burst.skillParams.6'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit5, {
            name: ct.chg('burst.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.charged1, {
            name: ct.chg('burst.skillParams.8'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.charged2, {
            name: ct.chg('burst.skillParams.8'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('burst.skillParams.9'),
          value: dm.burst.stam,
        },
        {
          node: infoMut(dmgFormulas.burst.plunge, {
            name: ct.chg('burst.skillParams.10'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.plungeLow, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.plungeHigh, {
            name: stg('plunging.high'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.energyGen, {
            name: ct.chg('burst.skillParams.12'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.13'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.14'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.15'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      value: condResolveStack,
      path: condResolveStackPath,
      name: ct.ch('burst.resolves'),
      states: Object.fromEntries(
        resolveStacks.map((c) => [
          c,
          {
            name: st('stack', { count: c }),
            fields: [
              {
                node: infoMut(resolveInitialBonus_, {
                  name: ct.ch('burst.resolveInitial_'),
                  unit: '%',
                }),
              },
              {
                node: infoMut(resolveInfusedBonus_, {
                  name: ct.ch('burst.resolveInfused_'),
                  unit: '%',
                }),
              },
            ],
          },
        ])
      ),
    }),
    ct.condTem('burst', {
      value: condInBurst,
      path: condInBurstPath,
      name: ct.ch('burst.active'),
      states: {
        on: {
          fields: [
            {
              text: st('infusion.electro'),
              variant: 'electro',
            },
            {
              text: st('incInterRes'),
            },
            {
              text: st('immuneToElectroCharged'),
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      canShow: equal(condInBurst, 'on', 1),
      fields: [
        {
          node: defIgn_,
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: dmgFormulas.passive2.energyRestore,
        },
        {
          node: dmgFormulas.passive2.passive2ElecDmgBonus,
        },
      ],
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
      canShow: unequal(input.activeCharKey, target.charKey, 1),
      name: ct.ch('c4.expires'),
      states: {
        c4: {
          fields: [
            {
              node: c4AtkBonusDisp,
            },
            {
              text: ct.chg('skill.skillParams.2'),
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
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
