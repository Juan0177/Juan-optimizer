import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4SkillBurstHit_cryo_enemyRes_,
  a4SkillBurstHit_hydro_enemyRes_,
  burstC5,
  c1AfterSkillBurst_cryo_critDMG_,
  c1AfterSkillBurst_stellarswirlAnemo_critDMG_,
  c2Stacks_cryo_dmgIncDisp,
  condA4SkillBurstHit,
  condA4SkillBurstHitPath,
  condC1AfterSkillBurst,
  condC1AfterSkillBurstPath,
  condC2Stacks,
  condC2StacksPath,
  data,
  dm,
  dmgFormulas,
  hydroCryoTeammates,
  key,
  skillC3,
} = characterFormulas.Escoffier

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i === 3 ? 2 : i}`),
          textSuffix: i >= 2 ? `(${i - 1})` : undefined,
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
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
          value: dm.charged.stam,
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.parfaitDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.bladeDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.bladeInterval,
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
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.1'),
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
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
        },
        {
          text: stg('duration'),
          value: (data) =>
            data.get(input.constellation).value >= 4
              ? `${dm.passive1.duration}s + ${dm.constellation4.durationInc}s = ${dm.passive1.duration + dm.constellation4.durationInc}`
              : dm.passive1.duration,
          unit: 's',
        },
      ],
    }),
    ct.headerTem('constellation4', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation4.durationInc,
          unit: 's',
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4SkillBurstHitPath,
      value: condA4SkillBurstHit,
      teamBuff: true,
      name: st('hitOp.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: a4SkillBurstHit_hydro_enemyRes_,
            },
            {
              node: a4SkillBurstHit_cryo_enemyRes_,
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
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1AfterSkillBurstPath,
      value: condC1AfterSkillBurst,
      teamBuff: true,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: c1AfterSkillBurst_cryo_critDMG_,
            },
            {
              node: c1AfterSkillBurst_stellarswirlAnemo_critDMG_,
            },
            {
              canShow: (data) =>
                data.get(unequal(hydroCryoTeammates, 4, 1)).value === 1,
              text: ct.ch('c1Disabled'),
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2StacksPath,
      value: condC2Stacks,
      teamBuff: true,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: [
            {
              node: c2Stacks_cryo_dmgIncDisp,
            },
            {
              text: st('triggerQuota'),
              value: dm.constellation2.triggerQuota,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
        {
          text: st('triggerQuota'),
          value: dm.constellation6.triggerQuota,
        },
        {
          text: stg('cd'),
          value: dm.constellation6.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
