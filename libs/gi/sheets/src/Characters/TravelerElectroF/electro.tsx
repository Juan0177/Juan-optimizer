import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

export default function electro(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerElectroF']['element']
) {
  const {
    burstC3,
    c2Thunder_electro_enemyRes_,
    condC2Thunder,
    condC2ThunderPath,
    condCharKey,
    condLockedPassive,
    condSkillAmulet,
    condSkillAmuletPath,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    p2_enerRech_,
    skillAmulet_enerRech_Disp,
    skillC5,
  } = f

  const ct = charTemplates(key)
  const [, ch] = trans('char', condCharKey)

  const burstEnergyRestore = infoMut(
    subscript(input.total.burstIndex, dm.burst.energyRestore),
    { name: ct.chg('burst.skillParmas.2') }
  )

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
            canShow: (data) => data.get(input.constellation).value < 4,
            node: infoMut(
              subscript(input.total.skillIndex, dm.skill.energyRestore),
              {
                name: ch('skill.enerRest.none'),
              }
            ),
          },
          {
            canShow: (data) => data.get(input.constellation).value >= 4,
            node: infoMut(
              subscript(input.total.skillIndex, dm.skill.energyRestore),
              {
                name: ch('skill.enerRest.over35'),
              }
            ),
          },
          {
            canShow: (data) => data.get(input.constellation).value >= 4,
            node: infoMut(
              prod(
                subscript(input.total.skillIndex, dm.skill.energyRestore),
                2
              ),
              { name: ch('skill.enerRest.under35') }
            ),
          },
          {
            text: ch('skill.amuletGenAmt'),
            value: (data) =>
              data.get(input.constellation).value >= 1
                ? dm.skill.amulets + dm.constellation1.addlAmulets
                : dm.skill.amulets,
          },
          {
            text: ct.chg('skill.skillParams.4'),
            value: dm.skill.amuletDuration,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: dm.skill.cd,
            unit: 's',
            fixed: 1,
          },
        ],
      },
      ct.condTem('skill', {
        value: condSkillAmulet,
        path: condSkillAmuletPath,
        name: ch('skill.absorb'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: skillAmulet_enerRech_Disp,
              },
              {
                text: stg('duration'),
                value: dm.skill.enerRech_duration,
                unit: 's',
              },
            ],
          },
        },
      }),
      ct.headerTem('passive1', {
        fields: [
          {
            text: ct.chg('passive1.description'),
          },
        ],
      }),
      ct.headerTem('passive2', {
        fields: [
          {
            node: infoMut(p2_enerRech_, { name: ch('passive2.enerRech_') }),
          },
        ],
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
            node: infoMut(dmgFormulas.burst.thunderDmg, {
              name: ct.chg('burst.skillParams.1'),
            }),
          },
          {
            node: infoMut(dmgFormulas.burst.thirdThunderDmg, {
              name: ch('burst.3rd'),
            }),
          },
          {
            text: ch('burst.thunderCd'),
            value: dm.burst.thunderCd,
            unit: 's',
            fixed: 1,
          },
          {
            node: infoMut(burstEnergyRestore, {
              name: ct.chg('burst.skillParams.2'),
              fixed: 1,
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
      ct.condTem('constellation2', {
        value: condC2Thunder,
        path: condC2ThunderPath,
        name: ch('c2.thunderHit'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: c2Thunder_electro_enemyRes_,
              },
              {
                text: stg('duration'),
                value: dm.constellation2.duration,
                unit: 's',
              },
            ],
          },
        },
      }),
    ]),

    passive1: ct.talentTem('passive1'),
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
            node: infoMut(dmgFormulas.lockedPassive.lightningDmg, {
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
