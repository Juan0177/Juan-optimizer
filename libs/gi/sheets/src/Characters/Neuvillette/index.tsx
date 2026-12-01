import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1StacksArr,
  a1Stacks_judgmentSpecialMult_,
  a4Arr,
  a4Hp_hydro_dmg_,
  autoC3,
  burstC5,
  c2Judgment_critDMG_,
  condA1Stacks,
  condA1StacksPath,
  condA4Hp,
  condA4HpPath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Neuvillette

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
      text: ct.chg('auto.fields.chargedLegal'),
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
    { text: ct.chg('auto.fields.chargedJudgment') },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.judgmentDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.hpRestore, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.hpLoss, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
      ],
    },
    ct.condTem('passive1', {
      value: condA1Stacks,
      path: condA1StacksPath,
      name: ct.ch('a1Cond'),
      states: objKeyMap(a1StacksArr, (stacks) => ({
        name: st('stack', { count: stacks }),
        fields: [
          {
            node: infoMut(a1Stacks_judgmentSpecialMult_, {
              name: ct.ch('judgmentSpecialMult_'),
            }),
          },
          {
            text: stg('duration'),
            value: dm.passive1.duration,
            unit: 's',
          },
        ],
      })),
    }),
    ct.headerTem('constellation2', {
      canShow: greaterEq(input.asc, 1, unequal(condA1Stacks, undefined, 1)),
      fields: [
        {
          node: infoMut(c2Judgment_critDMG_, {
            name: ct.ch('judgment_critDMG_'),
          }),
        },
      ],
    }),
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
          node: infoMut(dmgFormulas.skill.thornDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.thornInterval,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.dropletDuration,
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
          node: infoMut(dmgFormulas.burst.waterfallDmg, {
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

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4Hp,
      path: condA4HpPath,
      name: st('percentCurrentHP'),
      states: objKeyMap(a4Arr, (hp) => ({
        name: `${hp + 30}%`,
        fields: [
          {
            node: a4Hp_hydro_dmg_,
          },
        ],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.currentDmg, {
            name: ct.ch('currentDmg'),
          }),
        },
      ],
    },
  ]),
}
export default new CharacterSheet(sheet, data)
