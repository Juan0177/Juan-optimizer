import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condA1,
  condA1Path,
  condC2,
  condC2Path,
  condC6,
  condC6Path,
  condLk,
  condLkPath,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadiance,
  condLockStellarRadiancePath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA1HealingBonus_disp,
  nodeC2Atk_,
  nodeC2ChargedDmgInc,
  nodeC2NormalDmgInc,
  nodeC3,
  nodeC5,
  nodeC6Stellarconduct_dmgIncDisp,
  nodeC6Stellarswirl_dmgIncDisp,
  nodeLkStellarconduct_dmg_,
  nodeLkStellarswirl_dmg_,
  nodeLkSuperconduct_dmg_,
  nodeLkSwirl_dmg_,
} = characterFormulas.Qiqi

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
          multi: i === 2 || i === 3 ? 2 : undefined,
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
            name: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.castDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hitRegen, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.contRegen, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.tickDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.frostCoordDmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: dm.skill.frostCoordCd,
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: (data) =>
            data.get(condLockRevelation).value === 'on'
              ? dm.skill.newCd
              : dm.skill.cd,
          unit: 's',
        },
      ],
    },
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
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.stellarDmg, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      teamBuff: true,
      name: ct.ch('a1C'),
      value: condA1,
      path: condA1Path,
      states: {
        on: {
          fields: [
            {
              node: nodeA1HealingBonus_disp,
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
  passive2: ct.talentTem('passive2'),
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
    ct.condTem('lockedPassive', {
      path: condLockStellarRadiancePath,
      value: condLockStellarRadiance,
      teamBuff: true,
      canShow: lockRevelation,
      name: st('elementalReaction.stellar.radiance'),
      states: {
        on: {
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
    ct.condTem('lockedPassive', {
      path: condLkPath,
      value: condLk,
      teamBuff: true,
      canShow: equal(
        condLockRevelation,
        'on',
        unequal(condLockStellarRadiance, undefined, 1)
      ),
      name: ct.ch('lockCond'),
      states: {
        on: {
          fields: [
            {
              node: nodeLkSuperconduct_dmg_,
            },
            {
              node: nodeLkStellarconduct_dmg_,
            },
            {
              node: nodeLkSwirl_dmg_,
            },
            {
              node: nodeLkStellarswirl_dmg_,
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      name: st('enemyAffected.cryo'),
      states: {
        on: {
          fields: [
            {
              node: nodeC2NormalDmgInc,
            },
            {
              node: nodeC2ChargedDmgInc,
            },
          ],
        },
      },
    }),
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: nodeC2Atk_,
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal, {
            name: stg('healing'),
          }),
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condC6Path,
      value: condC6,
      teamBuff: true,
      canShow: equal(condLockRevelation, 'on', 1),
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              node: nodeC6Stellarconduct_dmgIncDisp,
            },
            {
              node: nodeC6Stellarswirl_dmgIncDisp,
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
