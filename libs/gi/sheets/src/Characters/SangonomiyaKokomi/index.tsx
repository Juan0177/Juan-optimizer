import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstChargedDmgInc,
  burstNormalDmgInc,
  burstSkillDmgInc,
  c2BurstHeal,
  c2SkillHeal,
  c4AtkSpd_,
  c6Hydro_,
  condBurst,
  condBurstPath,
  condC2,
  condC2Path,
  condC6,
  condC6Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
  passiveCritRate_,
  passiveHeal_,
} = characterFormulas.SangonomiyaKokomi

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
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.skill.heal, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.4'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.6'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.7'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      value: condBurst,
      path: condBurstPath,
      name: ct.ch('burst'),
      states: {
        on: {
          fields: [
            {
              node: burstNormalDmgInc,
            },
            {
              node: burstChargedDmgInc,
            },
            {
              node: burstSkillDmgInc,
            },
            {
              text: ct.chg('burst.skillParams.5'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation4', {
      canShow: equal(condBurst, 'on', 1),
      fields: [
        {
          node: c4AtkSpd_,
        },
        {
          text: st('enerRegenPerHit'),
          value: dm.c4.energy,
          fixed: 1,
        },
      ],
    }),
    ct.condTem('constellation6', {
      canShow: equal(condBurst, 'on', 1),
      path: condC6Path,
      value: condC6,
      name: ct.ch('c6'),
      states: {
        on: { fields: [{ node: c6Hydro_ }] },
      },
    }),
  ]),

  passive: ct.talentTem('passive', [
    {
      fields: [
        {
          node: passiveHeal_,
        },
        {
          node: passiveCritRate_,
        },
      ],
    },
  ]),
  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2Path,
      value: condC2,
      name: ct.ch('c2'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c2SkillHeal, { name: ct.ch('c2SkillHeal') }),
            },
            {
              node: infoMut(c2BurstHeal, { name: ct.ch('c2BurstHeal') }),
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
