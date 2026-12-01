import { ColorText } from '@genshin-optimizer/common/ui'
import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

export default function pyro(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerPyroF']['element']
) {
  const {
    burstC5,
    c1Ns_all_dmg_disp,
    c1SkillActive_all_dmg_disp,
    c4AfterBurst_pyro_dmg_,
    c6InNs_charged_critDMG_,
    c6InNs_normal_critDMG_,
    c6InNs_plunging_critDMG_,
    condC1Ns,
    condC1NsPath,
    condC1SkillActive,
    condC1SkillActivePath,
    condC4AfterBurst,
    condC4AfterBurstPath,
    condC6InNs,
    condC6InNsPath,
    condCharKey,
    condLockedPassive,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    skillC3,
  } = f

  const ct = charTemplates(key)
  const [, ch] = trans('char', condCharKey)

  const talent: TalentSheet = {
    skill: ct.talentTem('skill', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.skill.blazingDmg, {
              name: ct.chg('skill.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.scorchingInstantDmg, {
              name: ct.chg('skill.skillParams.1'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.scorchingDmg, {
              name: ct.chg('skill.skillParams.2'),
            }),
          },
          {
            text: ct.chg('skill.skillParams.3'),
            value: dm.skill.nsLimit,
          },
          {
            text: stg('cd'),
            value: dm.skill.cd,
            unit: 's',
          },
        ],
      },
      ct.condTem('constellation1', {
        path: condC1SkillActivePath,
        value: condC1SkillActive,
        teamBuff: true,
        name: ch('c1Cond'),
        states: {
          on: {
            fields: [
              {
                node: c1SkillActive_all_dmg_disp,
              },
            ],
          },
        },
      }),
      ct.condTem('constellation1', {
        path: condC1NsPath,
        value: condC1Ns,
        canShow: equal(condC1SkillActive, 'on', 1),
        teamBuff: true,
        name: st('nightsoul.blessing'),
        states: {
          on: {
            fields: [
              {
                node: c1Ns_all_dmg_disp,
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
            node: infoMut(dmgFormulas.burst.dmg, {
              name: ct.chg('burst.skillParams.0'),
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
      ct.condTem('constellation4', {
        path: condC4AfterBurstPath,
        value: condC4AfterBurst,
        name: st('afterUse.burst'),
        states: {
          on: {
            fields: [
              {
                node: c4AfterBurst_pyro_dmg_,
              },
              {
                text: stg('duration'),
                value: dm.constellation4.duration,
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
    constellation6: ct.talentTem('constellation6', [
      ct.condTem('constellation6', {
        path: condC6InNsPath,
        value: condC6InNs,
        name: st('nightsoul.blessing'),
        states: {
          on: {
            fields: [
              {
                text: <ColorText color="pyro">{st('infusion.pyro')}</ColorText>,
              },
              {
                node: c6InNs_normal_critDMG_,
              },
              {
                node: c6InNs_charged_critDMG_,
              },
              {
                node: c6InNs_plunging_critDMG_,
              },
            ],
          },
        },
      }),
    ]),
  }
  return talent
}
