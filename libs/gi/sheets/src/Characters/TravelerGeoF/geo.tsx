import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

export default function geo(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerGeoF']['element']
) {
  const {
    burstC3,
    c1BurstArea_critRate_Disp,
    condC1BurstArea,
    condC1BurstAreaPath,
    condCharKey,
    condLockedPassive,
    condLockedPassiveHit,
    condLockedPassiveHitPath,
    dm,
    dmgFormulas,
    lockedPassiveHit_shield_,
    lockedPassive_charged_dmgInc,
    skillC5,
  } = f

  const ct = charTemplates(key)
  const [, ch] = trans('char', condCharKey)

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
            text: ct.chg('skill.skillParams.1'),
            value: (data) =>
              data.get(input.constellation).value >= 6
                ? `${dm.skill.duration}s + ${
                    dm.constellation6.skillDuration
                  }s = ${dm.skill.duration + dm.constellation6.skillDuration}`
                : dm.skill.duration,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: (data) =>
              data.get(input.asc).value >= 1
                ? `${dm.skill.cd}s - ${dm.passive1.skill_cdRed}s = ${
                    dm.skill.cd - dm.passive1.skill_cdRed
                  }`
                : dm.skill.cd,
            unit: 's',
          },
        ],
      },
      ct.headerTem('passive1', {
        fields: [
          {
            text: st('skillCDRed'),
            value: dm.passive1.skill_cdRed,
            unit: 's',
          },
        ],
      }),
      ct.headerTem('constellation2', {
        fields: [
          {
            node: infoMut(dmgFormulas.constellation2.dmg, {
              name: ch('c2.key'),
            }),
          },
        ],
      }),
      ct.headerTem('constellation6', {
        fields: [
          {
            text: st('durationInc'),
            value: dm.constellation6.skillDuration,
            unit: 's',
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
            text: ct.chg('burst.skillParams.1'),
            value: (data) =>
              data.get(input.constellation).value >= 6
                ? `${dm.burst.duration}s + ${
                    dm.constellation6.burstDuration
                  }s = ${dm.burst.duration + dm.constellation6.burstDuration}`
                : dm.burst.duration,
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
      ct.condTem('constellation1', {
        value: condC1BurstArea,
        path: condC1BurstAreaPath,
        name: st('activeCharField'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: c1BurstArea_critRate_Disp,
              },
              {
                text: st('incInterRes'),
              },
            ],
          },
        },
      }),
      ct.headerTem('constellation4', {
        fields: [
          {
            text: st('enerRegenPerHit'),
            value: dm.constellation4.energyRestore,
          },
        ],
      }),
      ct.headerTem('constellation6', {
        fields: [
          {
            text: st('durationInc'),
            value: dm.constellation6.burstDuration,
            unit: 's',
          },
        ],
      }),
    ]),

    passive1: ct.talentTem('passive1'),
    passive2: ct.talentTem('passive2', [
      ct.fieldsTem('passive2', {
        fields: [
          {
            node: infoMut(dmgFormulas.passive2.dmg, {
              name: ch('passive2.key'),
            }),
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
            node: lockedPassive_charged_dmgInc,
          },
          {
            text: stg('cd'),
            value: dm.lockedPassive.cd,
            unit: 's',
          },
        ],
      }),
      ct.condTem('lockedPassive', {
        canShow: equal(condLockedPassive, 'on', 1),
        path: condLockedPassiveHitPath,
        value: condLockedPassiveHit,
        name: st('hitOp.none'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: lockedPassiveHit_shield_,
              },
              {
                text: stg('duration'),
                value: dm.lockedPassive.duration,
                unit: 's',
              },
            ],
          },
        },
      }),
    ]),
    constellation1: ct.talentTem('constellation1'),
    constellation2: ct.talentTem('constellation2'),
    constellation3: ct.talentTem('constellation3', [
      { fields: [{ node: burstC3 }] },
    ]),
    constellation4: ct.talentTem('constellation4'),
    constellation5: ct.talentTem('constellation5', [
      { fields: [{ node: skillC5 }] },
    ]),
    constellation6: ct.talentTem('constellation6'),
  }
  return talent
}
