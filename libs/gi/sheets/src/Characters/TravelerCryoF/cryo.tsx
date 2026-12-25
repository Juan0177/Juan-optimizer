import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap, objKeyValMap } from '@genshin-optimizer/common/util'
import type { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  allStellarReactionKeys,
  type CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

export default function cryo(
  key: CharacterSheetKey,
  f: (typeof characterFormulas)['TravelerCryoF']['element']
) {
  const {
    a0_stellarconduct_baseDmg_,
    a0_stellarswirl_baseDmg_,
    a1ScStar_charged_dmgInc,
    a1ScStar_normal_dmgInc,
    a1ScStar_plunging_dmgInc,
    a4_eleMas,
    burstC3,
    burstFrostglow_javelinStellarconduct_addlMult_,
    burstFrostglow_javelinStellarswirl_addlMult_,
    burstFrostglow_javelin_addlMult_,
    c2ActiveStellar_eleMas_disp,
    c2Crystal_eleMas_disp,
    c6Frostglow_stellar_dmg_disp,
    condA0StellarRadiance,
    condA0StellarRadiancePath,
    condA1ScStar,
    condA1ScStarPath,
    condBurstFrostglow,
    condBurstFrostglowPath,
    condC2ActiveStellar,
    condC2ActiveStellarPath,
    condC2Crystal,
    condC2CrystalPath,
    condCharKey,
    condLockedPassive,
    dm,
    dmgFormulas,
    frostglowArr,
    lockedPassive_charged_dmgInc,
    skillC5,
  } = f

  const [, ch] = trans('char', condCharKey)
  const ct = charTemplates(key)
  const c6Frostglow_stellar_dmg_dispObj = objKeyValMap(
    allStellarReactionKeys,
    (k) => [
      `${k}_dmg_`,
      infoMut(
        { ...c6Frostglow_stellar_dmg_disp },
        { path: `${k}_dmg_`, isTeamBuff: true }
      ),
    ]
  )

  const talent: TalentSheet = {
    skill: ct.talentTem('skill', [
      {
        fields: [
          {
            node: infoMut(dmgFormulas.skill.skillDmg, {
              name: ct.chg('skill.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.skill.crystalDmg, {
              name: ct.chg('skill.skillParams.1'),
            }),
          },
          {
            text: ct.chg('skill.skillParams.2'),
            value: dm.skill.starDuration,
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
            node: infoMut(dmgFormulas.burst.javelinDmg, {
              name: ct.chg('burst.skillParams.0'),
            }),
          },
          {
            node: infoMut(dmgFormulas.burst.javelinStellarconductDmg, {
              name: ct.chg('burst.skillParams.2'),
            }),
          },
          {
            node: infoMut(dmgFormulas.burst.javelinStellarswirlDmg, {
              name: ct.chg('burst.skillParams.4'),
            }),
          },
          {
            text: ct.chg('burst.skillParams.6'),
            value: dm.burst.numStrikes,
          },
          {
            text: ct.chg('burst.skillParams.7'),
            value: dm.burst.addlStrikes,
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
        path: condBurstFrostglowPath,
        value: condBurstFrostglow,
        name: ch('burstCond'),
        states: objKeyMap(frostglowArr, (stack) => ({
          name: st('stack', { count: stack }),
          fields: [
            {
              node: infoMut(burstFrostglow_javelin_addlMult_, {
                name: ct.chg('burst.skillParams.1'),
                unit: '%',
              }),
            },
            {
              node: infoMut(burstFrostglow_javelinStellarconduct_addlMult_, {
                name: ct.chg('burst.skillParams.3'),
                unit: '%',
              }),
            },
            {
              node: infoMut(burstFrostglow_javelinStellarswirl_addlMult_, {
                name: ct.chg('burst.skillParams.5'),
                unit: '%',
              }),
            },
          ],
        })),
      }),
      ct.headerTem('constellation6', {
        teamBuff: true,
        fields: [
          ...Object.values(c6Frostglow_stellar_dmg_dispObj).map((node) => ({
            node,
          })),
          {
            text: stg('duration'),
            value: dm.constellation6.duration,
            unit: 's',
          },
        ],
      }),
    ]),

    passive1: ct.talentTem('passive1', [
      ct.condTem('passive1', {
        path: condA1ScStarPath,
        value: condA1ScStar,
        name: ch('a1Cond'),
        canShow: equal(condA0StellarRadiance, 'sc', 1),
        states: {
          on: {
            fields: [
              {
                text: <ColorText color="cryo">{st('infusion.cryo')}</ColorText>,
              },
              {
                node: a1ScStar_normal_dmgInc,
              },
              { node: a1ScStar_charged_dmgInc },
              {
                node: a1ScStar_plunging_dmgInc,
              },
            ],
          },
        },
      }),
    ]),
    passive2: ct.talentTem('passive2', [
      {
        fields: [
          {
            node: a4_eleMas,
          },
        ],
      },
    ]),
    passive3: ct.talentTem('passive3', [
      ct.headerTem('passive3', {
        teamBuff: true,
        fields: [
          {
            node: a0_stellarconduct_baseDmg_,
          },
          {
            node: a0_stellarswirl_baseDmg_,
          },
        ],
      }),
      ct.condTem('passive3', {
        path: condA0StellarRadiancePath,
        value: condA0StellarRadiance,
        name: st('elementalReaction.stellar.radiance'),
        states: {
          sc: {
            name: st('elementalReaction.polestar.inside'),
            fields: [
              {
                text: st('elementalReaction.stellar.gainRadianceSc'),
              },
            ],
          },
          ss: {
            name: st('elementalReaction.stellarswirl'),
            fields: [
              {
                text: st('elementalReaction.stellar.gainRadianceSs'),
              },
              {
                text: stg('duration'),
                value: 8,
                unit: 's',
              },
            ],
          },
        },
      }),
    ]),
    lockedPassive: ct.talentTem('lockedPassive', [
      ct.fieldsTem('lockedPassive', {
        canShow: equal(condLockedPassive, 'on', 1),
        fields: [
          {
            node: infoMut(dmgFormulas.lockedPassive.dmg1, {
              name: ch('caDmg'),
              textSuffix: '(1)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.dmg2, {
              name: ch('caDmg'),
              textSuffix: '(2)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.stellarconductDmg1, {
              name: ch('caScDmg'),
              textSuffix: '(1)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.stellarconductDmg2, {
              name: ch('caScDmg'),
              textSuffix: '(2)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.stellarswirlDmg1, {
              name: ch('caSsDmg'),
              textSuffix: '(1)',
            }),
          },
          {
            node: infoMut(dmgFormulas.lockedPassive.stellarswirlDmg2, {
              name: ch('caSsDmg'),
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
    constellation2: ct.talentTem('constellation2', [
      ct.condTem('constellation2', {
        path: condC2CrystalPath,
        value: condC2Crystal,
        teamBuff: true,
        name: ch('c2CrystalCond'),
        states: {
          on: {
            fields: [
              {
                node: c2Crystal_eleMas_disp,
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
      ct.condTem('constellation2', {
        path: condC2ActiveStellarPath,
        value: condC2ActiveStellar,
        teamBuff: true,
        canShow: equal(condC2Crystal, 'on', 1),
        name: st('elementalReaction.stellar.triggerOrHit'),
        states: {
          on: {
            fields: [
              {
                node: c2ActiveStellar_eleMas_disp,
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
