import { ColorText } from '@genshin-optimizer/common/ui'
import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  absorbableEle,
  type CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

export default function anemo(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerAnemoF']['element']
) {
  const {
    condBurstAbsorption,
    condBurstAbsorptionPath,
    condC6,
    condC6Path,
    condCharKey,
    condLockedPassive,
    condSkillAbsorption,
    condSkillAbsorptionPath,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    nodeC2,
    nodeC3,
    nodeC5,
    nodeC6,
    nodesC6,
  } = f

  const [, ch] = trans('char', condCharKey)
  const ct = charTemplates(key)

  const talent: TalentSheet = {
    skill: ct.talentTem('skill', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.skill.initial_dmg, {
              name: ct.chg('skill.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.initial_max, {
              name: ct.chg('skill.skillParams.1'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.storm_dmg, {
              name: ct.chg('skill.skillParams.2'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.storm_max, {
              name: ct.chg('skill.skillParams.3'),
            }),
          },
          {
            text: ct.chg('skill.skillParams.4'),
            value: dm.skill.cd,
            unit: 's',
          },
          {
            text: ct.chg('skill.skillParams.5'),
            value: dm.skill.maxCd,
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
                  node: infoMut(dmgFormulas.skill.initial_ele_dmg, {
                    name: ch('initialEleDmg'),
                  }),
                },
                {
                  node: infoMut(dmgFormulas.skill.max_ele_dmg, {
                    name: ch('maxEleDmg'),
                    multi: 4,
                  }),
                },
                {
                  node: infoMut(dmgFormulas.skill.storm_ele_dmg, {
                    name: ch('stormEleDmg'),
                  }),
                },
                {
                  node: infoMut(dmgFormulas.skill.storm_ele_max, {
                    name: ch('stormEleMaxDmg'),
                  }),
                },
              ],
            },
          ])
        ),
      }),
      ct.headerTem('constellation4', {
        fields: [
          {
            text: ch('c4'),
            value: 10,
            unit: '%',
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
            text: ct.chg('burst.skillParams.2'),
            value: dm.burst.duration,
            unit: 's',
          },
          {
            text: ct.chg('burst.skillParams.3'),
            value: dm.burst.cd,
            unit: 's',
          },
          {
            text: ct.chg('burst.skillParams.4'),
            value: dm.burst.enerCost,
          },
        ],
      },
      ct.condTem('burst', {
        value: condBurstAbsorption,
        path: condBurstAbsorptionPath,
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
                  node: infoMut(dmgFormulas.burst.absorb, {
                    name: ct.chg('burst.skillParams.1'),
                  }),
                },
              ],
            },
          ])
        ),
      }),
      ct.condTem('constellation6', {
        // C6 anemo
        value: condC6,
        path: condC6Path,
        teamBuff: true,
        name: ch('c6'),
        states: {
          on: {
            fields: [
              {
                node: nodeC6,
              },
              {
                text: stg('duration'),
                value: 10,
                unit: 's',
              },
            ],
          },
        },
      }),
      ct.condTem('constellation6', {
        // C6 elemental
        value: condBurstAbsorption,
        path: condBurstAbsorptionPath,
        name: st('eleAbsor'),
        teamBuff: true,
        canShow: equal(condC6, 'on', 1),
        states: Object.fromEntries(
          absorbableEle.map((eleKey) => [
            eleKey,
            {
              name: (
                <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
              ),
              fields: [
                {
                  node: nodesC6[`${eleKey}_enemyRes_`],
                },
                {
                  text: stg('duration'),
                  value: 10,
                  unit: 's',
                },
              ],
            },
          ])
        ),
      }),
    ]),
    passive1: ct.talentTem('passive1', [
      ct.fieldsTem('passive1', {
        fields: [
          {
            node: infoMut(dmgFormulas.passive1.dmg, { name: ch('p1') }),
          },
        ],
      }),
    ]),
    passive2: ct.talentTem('passive2', [
      ct.fieldsTem('passive2', {
        fields: [
          {
            node: infoMut(dmgFormulas.passive2.heal, { name: stg('healing') }),
          },
        ],
      }),
    ]),
    lockedPassive: ct.talentTem('lockedPassive', [
      ct.fieldsTem('lockedPassive', {
        canShow: equal(condLockedPassive, 'on', 1),
        fields: [
          {
            node: infoMut(dmgFormulas.lockedPassive.dmg1, {
              name: ct.chg('auto.skillParams.5'),
              textSuffix: '(1)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.dmg2, {
              name: ct.chg('auto.skillParams.5'),
              textSuffix: '(2)',
            }),
          },
          ...absorbableEle.map((ele) => ({
            node: infoMut(dmgFormulas.lockedPassive[ele], { name: st('dmg') }),
          })),
          {
            node: lockedPassive_charged_dmgInc,
          },
          {
            text: stg('cd'),
            value: dm.lockedPassive.cd,
            unit: 's',
          },
        ],
      }),
    ]),
    constellation1: ct.talentTem('constellation1'),
    constellation2: ct.talentTem('constellation2', [
      { fields: [{ node: nodeC2 }] },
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
  return talent
}
