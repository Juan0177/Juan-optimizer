import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { equal, infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4EnemiesArr,
  burstC3,
  c1ModeMult,
  c6StacksArr,
  c6_critDMG_,
  c6_critRate_,
  condA4EnemiesHit,
  condA4EnemiesHitPath,
  condC1Mode,
  condC1ModePath,
  condC2Prime,
  condC2PrimePath,
  condC6Stacks,
  condC6StacksPath,
  condCycloneActive,
  condCycloneActivePath,
  condLessThan3,
  condLessThan3Path,
  condMultiplication,
  condMultiplicationPath,
  condSubtraction,
  condSubtractionPath,
  condSuperposition,
  condSuperpositionPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Somnia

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
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
          value: dm.charged.stamina,
          unit: '/s',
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
    ct.condTem('constellation1', {
      value: condC1Mode,
      path: condC1ModePath,
      name: ct.ch('c1Cond'),
      states: {
        average: {
          name: ct.ch('average'),
          fields: [
            {
              node: c1ModeMult,
            },
          ],
        },
        always: {
          name: ct.ch('always'),
          fields: [
            {
              node: c1ModeMult,
            },
          ],
        },
      },
    }),
  ]),

  skill: ct.talentTem('skill', [
    ct.fieldsTem('skill', {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('skill', {
      value: condSuperposition,
      path: condSuperpositionPath,
      name: ct.ch('superpositionCond'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.skill.normal_dmgInc,
            },
            {
              node: dmgFormulas.skill.charged_dmgInc,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      value: condC2Prime,
      path: condC2PrimePath,
      name: ct.ch('c2Cond'),
      canShow: equal(condSuperposition, 'on', 1),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.constellation2.normal_dmgInc,
            },
            {
              node: dmgFormulas.constellation2.charged_dmgInc,
            },
          ],
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    ct.fieldsTem('burst', {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.initialDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.multDotDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.sunderDmg, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.addDotDmg, {
            name: ct.chg('burst.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.supernovaDmg, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.subDotDmg, {
            name: ct.chg('burst.skillParams.6'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.energyCost,
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('burst', {
      value: condCycloneActive,
      path: condCycloneActivePath,
      teamBuff: true,
      name: ct.ch('cycloneActiveCond'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.burst.eleMas,
            },
          ],
        },
      },
    }),
    ct.condTem('burst', {
      value: condSubtraction,
      path: condSubtractionPath,
      // Only show for Somnia
      canShow: equal(
        condCycloneActive,
        'on',
        equal(input.activeCharKey, key, 1)
      ),
      name: ct.ch('subCond'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.burst.sub_normal_dmgInc,
            },
            {
              node: dmgFormulas.burst.sub_charged_dmgInc,
            },
          ],
        },
      },
    }),
    ct.condTem('burst', {
      value: condMultiplication,
      path: condMultiplicationPath,
      teamBuff: true,
      // Only show for Somnia's teammates
      canShow: equal(
        condCycloneActive,
        'on',
        unequal(input.activeCharKey, key, 1)
      ),
      name: ct.ch('multCond'),
      states: {
        on: {
          fields: [
            {
              text: (
                <ColorText color="electro">{st('infusion.electro')}</ColorText>
              ),
            },
          ],
        },
      },
    }),
    ct.condTem('burst', {
      value: condLessThan3,
      path: condLessThan3Path,
      teamBuff: true,
      name: ct.ch('lessThan3Cond'),
      states: {
        on: {
          fields: [
            ...allElementWithPhyKeys.map((ele) => ({
              node: dmgFormulas.burst[ele],
            })),
            {
              text: stg('duration'),
              value: dm.burst.resDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      value: condA4EnemiesHit,
      path: condA4EnemiesHitPath,
      canShow: equal(condCycloneActive, 'on', 1),
      name: st('hitOp.burst'),
      states: objKeyMap(a4EnemiesArr, (stack) => ({
        name: st('hits', { count: stack }),
        fields: [
          {
            node: infoMut(dmgFormulas.passive2.eleMas, { path: 'eleMas' }),
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6Stacks,
      path: condC6StacksPath,
      name: ct.chg('constellation6.name'),
      states: objKeyMap(c6StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c6_critRate_,
          },
          {
            node: c6_critDMG_,
          },
          {
            text: stg('duration'),
            value: dm.constellation6.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
