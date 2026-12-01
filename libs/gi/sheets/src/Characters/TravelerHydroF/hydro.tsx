import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  type characterFormulas,
  healNode,
} from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
} from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

export default function hydro(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerHydroF']['element']
) {
  const {
    a4HpConsumedPercentArr,
    burstC5,
    condA4HpConsumedPercent,
    condA4HpConsumedPercentPath,
    condCharKey,
    condLockedPassive,
    condLockedPassiveHp,
    condLockedPassiveHpPath,
    condSkillSuffusion,
    condSkillSuffusionPath,
    dm,
    dmgFormulas,
    lockedPassiveHp_charged_dmgInc,
    lockedPassive_charged_dmgInc,
    skillC3,
  } = f

  const ct = charTemplates(key)
  const [, ch] = trans('char', condCharKey)
  // Taken off of optimization targets as it scales on receiving character's HP.
  const c6healing = greaterEq(
    input.constellation,
    6,
    healNode('hp', dm.constellation6.heal, 0)
  )

  const talent: TalentSheet = {
    skill: ct.talentTem('skill', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.skill.surgeDmg, {
              name: ct.chg('skill.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.dewdropDmg, {
              name: ct.chg('skill.skillParams.1'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.thornDmg, {
              name: ct.chg('skill.skillParams.2'),
            }),
          },
          {
            text: ct.chg('skill.skillParams.3'),
            value: dm.skill.thornInterval,
            unit: 's',
          },
          {
            node: infoMut(dmgFormulas.skill.suffusion_hpCost, {
              name: ct.chg('skill.skillParams.4'),
            }),
          },
          {
            text: ct.chg('skill.skillParams.6'),
            value: dm.skill.holdDuration,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: dm.skill.cd,
            unit: 's',
          },
        ],
      },
      ct.condTem('skill', {
        value: condSkillSuffusion,
        path: condSkillSuffusionPath,
        name: ch('skillCondName'),
        states: {
          on: {
            fields: [
              {
                node: infoMut(dmgFormulas.skill.suffusion_dewdrop_dmgInc, {
                  name: ch('dewdropDmgInc'),
                }),
              },
            ],
          },
        },
      }),
      ct.condTem('passive2', {
        value: condA4HpConsumedPercent,
        path: condA4HpConsumedPercentPath,
        name: ch('a4CondName'),
        states: objKeyMap(a4HpConsumedPercentArr, (percent) => ({
          name: `${percent * 100}%`,
          fields: [
            {
              node: infoMut(dmgFormulas.passive2.a4HpConsumed_surge_dmgInc, {
                name: ch('surgeDmgInc'),
              }),
            },
          ],
        })),
      }),
      ct.headerTem('constellation4', {
        fields: [
          {
            node: infoMut(dmgFormulas.constellation4.c4Shield, {
              name: st('dmgAbsorption.none'),
            }),
          },
          {
            node: infoMut(dmgFormulas.constellation4.c4HydroShield, {
              name: st('dmgAbsorption.hydro'),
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
            value: (data) =>
              data.get(input.constellation).value >= 2
                ? `${dm.burst.duration}s + ${
                    dm.constellation2.durationInc
                  }s = ${dm.burst.duration + dm.constellation2.durationInc}`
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
      ct.headerTem('constellation2', {
        fields: [
          {
            node: constant(dm.constellation2.movementSpdDec * -1, {
              path: 'moveSPD_',
            }),
          },
          {
            text: st('durationInc'),
            value: dm.constellation2.durationInc,
            unit: 's',
          },
        ],
      }),
    ]),

    passive1: ct.talentTem('passive1', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
          },
        ],
      },
      ct.headerTem('constellation1', {
        fields: [
          {
            text: stg('energyRegen'),
            value: dm.constellation1.energyRegen,
          },
        ],
      }),
    ]),
    passive2: ct.talentTem('passive2'),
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
            node: infoMut(dmgFormulas.lockedPassive.heal, {
              name: stg('healing'),
            }),
          },
          {
            node: lockedPassive_charged_dmgInc,
          },
        ],
      }),
      ct.condTem('lockedPassive', {
        path: condLockedPassiveHpPath,
        value: condLockedPassiveHp,
        canShow: equal(condLockedPassive, 'on', 1),
        name: ch('lockedPassiveCond'),
        states: {
          on: {
            fields: [
              {
                node: lockedPassiveHp_charged_dmgInc,
              },
            ],
          },
        },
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
    constellation6: ct.talentTem('constellation6', [
      ct.headerTem('constellation6', {
        fields: [
          {
            node: infoMut(c6healing, {
              name: stg('healing'),
            }),
          },
        ],
      }),
    ]),
  }
  return talent
}
