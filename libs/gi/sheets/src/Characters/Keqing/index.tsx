import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterBurstCritRate_,
  afterBurstEnerRech_,
  afterReactAtk_,
  afterRecastInfusion,
  c6Electro_dmg_,
  condAfterBurst,
  condAfterBurstPath,
  condAfterReact,
  condAfterReactPath,
  condAfterRecast,
  condAfterRecastPath,
  condC6Stack,
  condC6StackPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Keqing

const ct = charTemplates(key)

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
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(2)',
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
          node: infoMut(dmgFormulas.skill.stiletto, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.slash, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thunderclap, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, {
            name: ct.ch('c1DMG'),
          }),
        },
      ],
    }),
    ct.condTem('passive1', {
      value: condAfterRecast,
      path: condAfterRecastPath,
      name: ct.ch('recast'),
      states: {
        afterRecast: {
          fields: [
            {
              canShow: (data) =>
                data.get(afterRecastInfusion).value === elementKey,
              text: (
                <ColorText color="electro">{st('infusion.electro')}</ColorText>
              ),
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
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
          node: infoMut(dmgFormulas.burst.initial, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.slash, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.final, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('passive2', {
      value: condAfterBurst,
      path: condAfterBurstPath,
      name: st('afterUse.burst'),
      states: {
        afterBurst: {
          fields: [
            {
              node: afterBurstCritRate_,
            },
            {
              node: afterBurstEnerRech_,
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
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condAfterReact,
      path: condAfterReactPath,
      name: st('elementalReaction.electro'),
      states: {
        afterReact: {
          fields: [
            {
              node: afterReactAtk_,
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6Stack,
      path: condC6StackPath,
      name: st('hitOp.normalChargedSkillBurst'),
      states: objKeyMap(range(1, 4), (i) => ({
        name: st('stack', { count: i }),
        fields: [
          {
            node: c6Electro_dmg_,
          },
        ],
      })),
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
