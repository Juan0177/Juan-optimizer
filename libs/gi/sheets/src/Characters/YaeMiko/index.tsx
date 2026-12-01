import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condC1,
  condC1Path,
  condC2,
  condC2Arr,
  condC2Path,
  condC4,
  condC4Path,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadianceSc,
  condLockStellarRadianceScPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC1_electro_dmg_,
  nodeC1_stellarconduct_dmg_,
  nodeC2_eleMas,
  nodeC3,
  nodeC4,
  nodeC4_burst_dmg_,
  nodeC5,
  nodeC6_stellarconduct_critDMG_,
} = characterFormulas.YaeMiko

const lockRevelation = equal(condLockRevelation, 'on', 1)

const ct = charTemplates(key, lockRevelation)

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
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.skill.dmg1, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg2, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg3, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg4, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.duration,
          unit: 's',
        },

        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.cd,
        },
        {
          text: st('charges'),
          value: 3,
        },
      ],
    },
    ct.headerTem('constellation2', {
      fields: [
        {
          text: st('aoeInc'),
          value: dm.constellation2.aoeInc * 100,
          unit: '%',
        },
      ],
    }),
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: ct.ch('c4'),
      states: {
        hit: {
          fields: [
            {
              node: nodeC4,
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
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6'),
          value: dm.constellation6.defIgn_ * 100,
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
          node: infoMut(dmgFormulas.burst.tenkoDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          text: st('enerRegenPerHit'),
          value: dm.constellation1.enerRest,
        },
      ],
    }),
  ]),
  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.dmg, { name: ct.ch('a1Dmg') }),
        },
        {
          node: infoMut(dmgFormulas.passive1.stellarDmg, {
            name: ct.ch('a1StellarDmg'),
          }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    { fields: [{ node: dmgFormulas.passive2.nodeAsc4 }] },
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockRevelationPath,
      value: condLockRevelation,
      teamBuff: true,
      name: st('revelation.done'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.fieldsTem('lockedPassive', {
      fields: [
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg1, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg2, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg3, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg4, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg, {
            name: ct.ch('lockStellarDmg'),
          }),
        },
      ],
    }),
    ct.condTem('lockedPassive', {
      path: condLockStellarRadianceScPath,
      value: condLockStellarRadianceSc,
      teamBuff: true,
      canShow: lockRevelation,
      name: st('elementalReaction.polestar.inside'),
      states: {
        on: {
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1Path,
      value: condC1,
      teamBuff: true,
      canShow: equal(condLockRevelation, 'on', 1),
      name: st('elementalReaction.superconductOrStellarconduct'),
      states: {
        on: {
          fields: [
            {
              node: nodeC1_electro_dmg_,
            },
            {
              node: nodeC1_stellarconduct_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2Path,
      value: condC2,
      teamBuff: true,
      canShow: equal(condLockRevelation, 'on', 1),
      name: ct.ch('c2Cond'),
      states: objKeyMap(condC2Arr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: nodeC2_eleMas,
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    { fields: [{ node: nodeC4_burst_dmg_ }] },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    { fields: [{ node: nodeC6_stellarconduct_critDMG_ }] },
  ]),
}
export default new CharacterSheet(sheet, data)
