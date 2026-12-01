import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4StacksArr,
  a4_eleMas,
  afterBurst_bloom_dmg_,
  burstC3,
  c1AfterSkill_dendro_res_,
  c1AfterSkill_incHeal_,
  c2_atkSPD_,
  c4_bloom_dmg_,
  condA4Stacks,
  condA4StacksPath,
  condAfterBurst,
  condAfterBurstPath,
  condC1AfterSkill,
  condC1AfterSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Kaveh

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
          node: infoMut(dmgFormulas.charged.spin, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.final, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: `${dm.charged.stamina}/s`,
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
    ct.condTem('constellation1', {
      value: condC1AfterSkill,
      path: condC1AfterSkillPath,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: c1AfterSkill_dendro_res_,
            },
            {
              node: c1AfterSkill_incHeal_,
            },
            {
              text: stg('duration'),
              value: dm.c1.duration,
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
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
    ct.condTem('burst', {
      path: condAfterBurstPath,
      value: condAfterBurst,
      teamBuff: true,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              text: (
                <ColorText color="dendro">{st('infusion.dendro')}</ColorText>
              ),
              canShow: (data) => data.get(input.activeCharKey).value === key,
            },
            {
              node: afterBurst_bloom_dmg_,
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      path: condA4StacksPath,
      value: condA4Stacks,
      canShow: equal(condAfterBurst, 'on', 1),
      teamBuff: true, // for nahida
      name: st('hitOp.normalChargedOrPlunging'),
      states: objKeyMap(a4StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: a4_eleMas,
          },
        ],
      })),
    }),
    ct.headerTem('constellation2', {
      canShow: equal(condAfterBurst, 'on', 1),
      fields: [
        {
          node: c2_atkSPD_,
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
        },
        {
          text: stg('cd'),
          value: dm.passive1.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    { fields: [{ node: c4_bloom_dmg_ }] },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.ch('c6Dmg'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.c6.cd,
          unit: 's',
        },
      ],
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
