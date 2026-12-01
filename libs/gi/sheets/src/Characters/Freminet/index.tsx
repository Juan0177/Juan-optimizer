import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4AfterShatter_pressure_dmg_,
  c1Pressure_critRate_,
  c4C6StacksArr,
  c4Stacks_atk_,
  c6Stacks_critDMG_,
  condA4AfterShatter,
  condA4AfterShatterPath,
  condC4C6Stacks,
  condC4C6StacksPath,
  condStalk,
  condStalkPath,
  data,
  dm,
  dmgFormulas,
  key,
  normalC3,
  skillC5,
  stalkFrost_dmg_,
} = characterFormulas.Freminet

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
          node: infoMut(dmgFormulas.charged.spinningDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stamina,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.duration,
          unit: 's',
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
          node: infoMut(dmgFormulas.skill.thrustDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.frostDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level0Dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level1CryoDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level1PhysDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level2CryoDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level2PhysDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level3CryoDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level3PhysDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.level4Dmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thornDmg, {
            name: ct.chg('skill.skillParams.7'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.8'),
          value: dm.skill.thornInterval,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: (data) =>
            data.get(condStalk).value === 'on'
              ? `${dm.skill.cd}s - 70% = ${dm.skill.cd * 0.3}`
              : dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive2', {
      value: condA4AfterShatter,
      path: condA4AfterShatterPath,
      name: st('elementalReaction.shatter'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a4AfterShatter_pressure_dmg_, {
                name: ct.ch('pressure_dmg_'),
              }),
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
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(c1Pressure_critRate_, {
            name: ct.ch('pressure_critRate_'),
            icon: (
              <StatIcon
                statKey="critRate_"
                iconProps={{
                  fontSize: 'inherit',
                  color: KeyMap.getVariant('critRate_'),
                }}
              />
            ),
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
      value: condStalk,
      path: condStalkPath,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              text: st('skillCDRed'),
              value: 70,
              unit: '%',
            },
            {
              node: stalkFrost_dmg_,
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: normalC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4C6Stacks,
      path: condC4C6StacksPath,
      name: st('elementalReaction.cryo'),
      states: objKeyMap(c4C6StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c4Stacks_atk_,
          },
          {
            text: stg('duration'),
            value: dm.constellation4.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC4C6Stacks,
      path: condC4C6StacksPath,
      name: st('elementalReaction.cryo'),
      states: objKeyMap(c4C6StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c6Stacks_critDMG_,
          },
          {
            text: stg('duration'),
            value: dm.constellation4.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
