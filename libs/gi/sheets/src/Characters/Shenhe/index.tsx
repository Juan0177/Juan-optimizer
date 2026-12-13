import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  c4CritRate_,
  c4Inc,
  c6Quill_critDMG_,
  condAsc1,
  condAsc1Path,
  condAsc4,
  condAsc4Hold,
  condAsc4HoldPath,
  condAsc4Path,
  condBurst,
  condBurstPath,
  condC4,
  condC4Path,
  condQuill,
  condQuillPath,
  data,
  dm,
  dmgFormulas,
  en,
  grandAccord_atk_,
  key,
  nodeAsc1Disp,
  nodeAsc4Hold_charged_dmg_,
  nodeAsc4Hold_normal_dmg_,
  nodeAsc4Hold_plunging_dmg_,
  nodeAsc4Press_burst_dmg_,
  nodeAsc4Press_skill_dmg_,
  nodeBurstCryo_enemyRes_,
  nodeBurstPhysical_enemyRes_,
  nodeC2Disp,
  nodeC2StellarSwirlDisp,
  nodeC3,
  nodeC5,
  nodeSkill,
} = characterFormulas.Shenhe

const ct = charTemplates(key, en.isEnlightened)
const isEnlightened = (data: UIData) => !!data.get(en.isEnlightened).value
/** C1 Enlightened: the quills' trigger quota +2 (press) / +3 (hold) */
const quota = (base: number, addl: number) => (data: UIData) =>
  base +
  (data.get(input.constellation).value >= 1 && isEnlightened(data) ? addl : 0)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 3 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.ch('pressDuration'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.ch('pressQuota'),
          value: quota(dm.skill.trigger, dm.constellation1.pressQuota),
        },
        {
          text: stg('press.cd'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.hold, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.ch('holdDuration'),
          value: dm.skill.durationHold,
          unit: 's',
        },
        {
          text: ct.ch('holdQuota'),
          value: quota(dm.skill.triggerHold, dm.constellation1.holdQuota),
        },
        {
          text: stg('hold.cd'),
          value: dm.skill.cdHold,
          unit: 's',
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 1,
          text: st('charges'),
          value: 2,
        },
      ],
    },
    ct.condTem('skill', {
      teamBuff: true,
      value: condQuill,
      path: condQuillPath,
      name: ct.ch('quill'),
      states: {
        quill: {
          fields: [
            {
              node: nodeSkill,
            },
            {
              canShow: (data) => !!data.get(en.accord).value,
              text: ct.ch('enlightened.quillHydro'),
            },
            {
              node: c6Quill_critDMG_,
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      teamBuff: true,
      states: {
        press: {
          value: condAsc4,
          path: condAsc4Path,
          name: st('afterUse.skillPress'),
          fields: [
            {
              node: nodeAsc4Press_skill_dmg_,
            },
            {
              node: nodeAsc4Press_burst_dmg_,
            },
            ...[
              nodeAsc4Hold_normal_dmg_,
              nodeAsc4Hold_charged_dmg_,
              nodeAsc4Hold_plunging_dmg_,
            ].map((node) => ({ canShow: isEnlightened, node })),
            {
              text: stg('duration'),
              value: dm.passive2.durationPress,
              unit: 's',
            },
          ],
        },
        hold: {
          value: condAsc4Hold,
          path: condAsc4HoldPath,
          name: st('afterUse.skillHold'),
          fields: [
            {
              node: nodeAsc4Hold_normal_dmg_,
            },
            {
              node: nodeAsc4Hold_charged_dmg_,
            },
            {
              node: nodeAsc4Hold_plunging_dmg_,
            },
            ...[nodeAsc4Press_skill_dmg_, nodeAsc4Press_burst_dmg_].map(
              (node) => ({ canShow: isEnlightened, node })
            ),
            {
              text: stg('duration'),
              value: dm.passive2.durationHold,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      name: ct.ch('c4'),
      states: objKeyMap(
        range(1, 50).map((i) => i),
        (i) => ({
          name: st('stack', { count: i }),
          fields: [{ node: c4Inc }, { node: c4CritRate_ }],
        })
      ),
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.chg('constellation6.description'),
        },
      ],
      teamBuff: true,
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
          node: infoMut(dmgFormulas.burst.dot, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.burst.duration} + ${dm.constellation2.durationInc} = ${
                  dm.burst.duration + dm.constellation2.durationInc
                }`
              : dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      teamBuff: true,
      value: condBurst,
      path: condBurstPath,
      name: st('opponentsField'),
      states: {
        burst: {
          fields: [
            {
              node: nodeBurstCryo_enemyRes_,
            },
            {
              node: nodeBurstPhysical_enemyRes_,
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      value: condAsc1,
      path: condAsc1Path,
      teamBuff: true,
      name: st('activeCharField'),
      states: {
        field: {
          fields: [
            {
              node: nodeAsc1Disp, // Jank
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation2.durationInc,
          unit: 's',
        },
        {
          node: nodeC2Disp,
        },
        {
          node: nodeC2StellarSwirlDisp,
        },
      ],
      teamBuff: true,
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'yin', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.accord,
      text: st('enlightened.accord'),
      fields: [{ text: ct.ch('enlightened.quillHydro') }],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.grandAccord, 1, en.isEnlightened),
      fields: [{ node: grandAccord_atk_ }],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: st('addlCharges'),
          value: 1,
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
