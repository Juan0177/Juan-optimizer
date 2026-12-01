import { ColorText } from '@genshin-optimizer/common/ui'
import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstC3,
  c2_kickDmg_,
  c2_kickPressDmg_,
  c6_daruma_dmg_inc,
  c6_daruma_heal_inc,
  condC2SkillStack,
  condC2SkillStackPath,
  condSkillAbsorption,
  condSkillAbsorptionPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Sayu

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
          multi: i === 2 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.wheelDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.kickPressDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.kickHoldDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: `${dm.skill.cdMin}s ~ ${dm.skill.cdMax}`,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkillAbsorption,
      path: condSkillAbsorptionPath,
      name: st('eleAbsor'),
      states: Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          {
            name: (
              <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
            ),
            fields: [
              {
                node: infoMut(dmgFormulas.skill.eleWheelDmg, {
                  name: ct.chg('skill.skillParams.3'),
                }),
              },
              {
                node: infoMut(dmgFormulas.skill.eleKickDmg, {
                  name: ct.chg('skill.skillParams.4'),
                }),
              },
            ],
          },
        ])
      ),
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(c2_kickPressDmg_, { name: ct.ch('c2KickPressDmg_') }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      value: condC2SkillStack,
      path: condC2SkillStackPath,
      name: ct.ch('c2Cond'),
      states: Object.fromEntries(
        range(1, dm.constellation2.maxStacks).map((stack) => [
          stack,
          {
            name: st('seconds', { count: stack * 0.5 }),
            fields: [
              {
                node: infoMut(c2_kickDmg_, {
                  name: ct.ch('c2KickDmg_'),
                  unit: '%',
                }),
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
          node: infoMut(dmgFormulas.burst.pressDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.pressHeal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.darumaDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.darumaHeal, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: ct.ch('burstHits'),
          value: dm.burst.darumaHits,
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.extraHeal, {
            name: ct.ch('p2Heal'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(c6_daruma_dmg_inc, { name: ct.ch('c6DarumaDmgInc') }),
        },
        {
          node: infoMut(c6_daruma_heal_inc, { name: ct.ch('c6DarumaHealInc') }),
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
    ct.fieldsTem('constellation4', {
      fields: [
        {
          text: stg('energyRegen'),
          value: dm.constellation4.ener,
          fixed: 1,
        },
        {
          text: stg('cd'),
          value: dm.constellation4.cd,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
