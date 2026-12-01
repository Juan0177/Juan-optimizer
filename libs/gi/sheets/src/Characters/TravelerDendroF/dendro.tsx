import { ColorText } from '@genshin-optimizer/common/ui'
import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import type { Palette } from '@mui/material'
import { st, stg } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

export default function dendro(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerDendroF']['element']
) {
  const {
    a1StacksArr,
    a1_eleMas_disp,
    a4_burst_dmg_,
    a4_skill_dmg_,
    burstC5,
    c6_dendro_dmg_disp,
    c6_ele_dmg_disp,
    condA1Stacks,
    condA1StacksPath,
    condC6BurstEffect,
    condC6BurstEffectPath,
    condC6BurstEle,
    condC6BurstElePath,
    condLockedPassive,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    skillC3,
  } = f

  const ct = charTemplates(key)

  const talent: TalentSheet = {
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
    ]),

    burst: ct.talentTem('burst', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.burst.lampDmg, {
              name: ct.chg('burst.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.burst.explosionDmg, {
              name: ct.chg('burst.skillParams.1'),
            }),
          },
          {
            text: ct.chg('burst.skillParams.2'),
            value: (data) =>
              data.get(input.constellation).value >= 2
                ? `${dm.burst.lampDuration}s + ${
                    dm.constellation2.durationInc
                  }s = ${dm.burst.lampDuration + dm.constellation2.durationInc}`
                : dm.burst.lampDuration,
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
      ct.condTem('passive1', {
        path: condA1StacksPath,
        value: condA1Stacks,
        teamBuff: true,
        name: st('stacks'),
        states: Object.fromEntries(
          a1StacksArr.map((stack) => [
            stack,
            {
              name: st('stack', { count: stack }),
              fields: [
                {
                  node: a1_eleMas_disp,
                },
              ],
            },
          ])
        ),
      }),
      ct.headerTem('constellation2', {
        fields: [
          {
            text: st('durationInc'),
            value: dm.constellation2.durationInc,
            unit: 's',
          },
        ],
      }),
      ct.condTem('constellation6', {
        path: condC6BurstEffectPath,
        value: condC6BurstEffect,
        teamBuff: true,
        name: st('activeCharField'),
        states: {
          on: {
            fields: [
              {
                node: c6_dendro_dmg_disp,
              },
            ],
          },
        },
      }),
      ct.condTem('constellation6', {
        path: condC6BurstElePath,
        value: condC6BurstEle,
        teamBuff: true,
        canShow: equal(condC6BurstEffect, 'on', 1),
        name: st('eleAbsor'),
        states: Object.fromEntries(
          Object.entries(c6_ele_dmg_disp).map(([ele, node]) => [
            ele,
            {
              name: (
                <ColorText color={ele as keyof Palette}>
                  {stg(`element.${ele}`)}
                </ColorText>
              ),
              fields: [
                {
                  node: infoMut(node, {
                    path: `${ele}_dmg_`,
                    isTeamBuff: true,
                  }),
                },
              ],
            },
          ])
        ),
      }),
    ]),

    passive1: ct.talentTem('passive1'),
    passive2: ct.talentTem('passive2', [
      ct.fieldsTem('passive2', {
        fields: [
          {
            node: a4_skill_dmg_,
          },
          {
            node: a4_burst_dmg_,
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
          {
            node: infoMut(dmgFormulas.lockedPassive.vinecoreDmg, {
              name: st('dmg'),
            }),
          },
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
    constellation2: ct.talentTem('constellation2'),
    constellation3: ct.talentTem('constellation3', [
      { fields: [{ node: skillC3 }] },
    ]),
    constellation4: ct.talentTem('constellation4'),
    constellation5: ct.talentTem('constellation5', [
      { fields: [{ node: burstC5 }] },
    ]),
    constellation6: ct.talentTem('constellation6'),
  }
  return talent
}
