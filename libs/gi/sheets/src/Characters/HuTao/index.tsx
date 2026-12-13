import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { equal, infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1Papilio_critRate_disp,
  atk,
  c1_dmg_,
  c1Umbra_charged_dmgInc,
  c1UmbraStacks,
  c2_charged_dmgInc,
  c2_normal_dmgInc,
  c4_burst_dmgInc,
  c6_critDMG_,
  condA1,
  condA1Papilio,
  condA1PapilioPath,
  condA1Path,
  condA4,
  condA4Mid,
  condA4MidPath,
  condA4Path,
  condAfterlife,
  condAfterlifePath,
  condC1Umbra,
  condC1UmbraPath,
  condC2BloodBlossom,
  condC2BloodBlossomPath,
  condC4,
  condC4Path,
  condC6,
  condC6Path,
  critRateTeam_1Disp,
  critRateTeam_2Disp,
  critRate_,
  data,
  dm,
  dmgFormulas,
  ele_res_s,
  en,
  grandAccord_critDMG_,
  key,
  nodeC3,
  nodeC5,
  pyro_dmg_,
} = characterFormulas.HuTao

const ct = charTemplates(key, en.isEnlightened)
const isEnlightened = (data: UIData) => !!data.get(en.isEnlightened).value
const hasAccord = (data: UIData) => !!data.get(en.accord).value

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 5 ? 0 : -1)}`),
          textSuffix: i === 4 ? '(1)' : i === 5 ? '(2)' : '',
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
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.7'),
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.bloodBlossomDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condAfterlife,
      path: condAfterlifePath,
      name: ct.ch('paramita.enter'),
      states: {
        on: {
          fields: [
            {
              text: ct.chg('skill.skillParams.0'),
              value: dm.skill.activationCost * 100, // Convert to percentage
              unit: st('percentCurrentHP'),
            },
            {
              node: atk,
            },
            {
              text: st('infusion.pyro'),
              variant: 'pyro',
            },
            {
              text: st('incInterRes'),
            },
            {
              text: ct.chg('skill.skillParams.4'),
              value: dm.skill.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: dmgFormulas.constellation2.skill_dmgInc,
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
          node: infoMut(dmgFormulas.burst.lowHpDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.regen, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.lowHpRegen, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          canShow: hasAccord,
          text: ct.chg('burst.skillParams.6'),
          value: (data) =>
            dm.burst.singleRegen_[data.get(input.total.burstIndex).value] * 100,
          unit: '%',
        },
        {
          canShow: hasAccord,
          node: infoMut(dmgFormulas.burst.regenSingle, {
            name: ct.ch('enlightened.regenSingle'),
          }),
        },
        {
          canShow: hasAccord,
          node: infoMut(dmgFormulas.burst.lowHpRegenSingle, {
            name: ct.ch('enlightened.lowHpRegenSingle'),
          }),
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
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('constellation2.applyBloodBlossom'),
        },
      ],
    }),
    ct.headerTem('constellation4', {
      canShow: en.isEnlightened,
      fields: [{ node: c4_burst_dmgInc }],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1,
      path: condA1Path,
      teamBuff: true,
      name: ct.ch('paramita.end'),
      states: {
        on: {
          fields: [
            {
              node: critRateTeam_1Disp,
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      value: condA1Papilio,
      path: condA1PapilioPath,
      teamBuff: true,
      canShow: en.isEnlightened,
      name: ct.ch('enlightened.a1Papilio'),
      states: {
        on: {
          fields: [{ node: a1Papilio_critRate_disp }],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4,
      path: condA4Path,
      name: st('lessEqPercentHP', { percent: dm.passive2.minHp * 100 }),
      states: {
        on: {
          fields: [
            {
              node: pyro_dmg_,
            },
            {
              canShow: isEnlightened,
              text: ct.ch('enlightened.a4Linger'),
              value: dm.passive2.lowDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      value: condA4Mid,
      path: condA4MidPath,
      canShow: equal(en.isEnlightened, 1, unequal(condA4, 'on', 1)),
      name: st('lessEqPercentHP', { percent: dm.passive2.midHp * 100 }),
      states: {
        on: {
          fields: [{ node: pyro_dmg_ }],
        },
      },
    }),
  ]),
  lockedPassive: enlightenedTalent(ct, key, 'yang', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.accord,
      text: st('enlightened.accord'),
      fields: [
        {
          text: ct.ch('enlightened.normalMult'),
          value: dm.lockedPassive.normalMult * 100,
          unit: '%',
        },
        {
          text: ct.ch('enlightened.chargedMult'),
          value: dm.lockedPassive.chargedMult * 100,
          unit: '%',
        },
      ],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.grandAccord, 1, en.isEnlightened),
      fields: [{ node: grandAccord_critDMG_ }],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      canShow: en.accord,
      fields: [
        { node: infoMut({ ...c1_dmg_ }, { path: 'normal_dmg_' }) },
        { node: infoMut({ ...c1_dmg_ }, { path: 'charged_dmg_' }) },
      ],
    }),
    ct.condTem('constellation1', {
      value: condC1Umbra,
      path: condC1UmbraPath,
      canShow: en.accord,
      name: ct.ch('enlightened.c1Umbra'),
      states: Object.fromEntries(
        c1UmbraStacks.map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [{ node: c1Umbra_charged_dmgInc }],
          },
        ])
      ),
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2BloodBlossom,
      path: condC2BloodBlossomPath,
      canShow: en.accord,
      name: ct.ch('enlightened.c2BloodBlossom'),
      states: {
        on: {
          fields: [{ node: c2_normal_dmgInc }, { node: c2_charged_dmgInc }],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: ct.ch('constellation4.condName'),
      states: {
        on: {
          fields: [
            {
              node: critRateTeam_2Disp,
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
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: ct.ch('constellation6.condName'),
      states: {
        on: {
          fields: [
            ...allElementWithPhyKeys.map((ele) => ({ node: ele_res_s[ele] })),
            {
              node: critRate_,
            },
            {
              node: c6_critDMG_,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: (data) =>
                hasAccord(data) ? dm.constellation6.accordCd : 60,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.fieldsTem('constellation6', {
      canShow: en.accord,
      fields: [
        {
          text: ct.ch('enlightened.c6Threshold'),
          value: dm.constellation6.accordMinHp * 100,
          unit: '%',
        },
        {
          node: infoMut(dmgFormulas.constellation6.fatalHeal, {
            name: ct.ch('enlightened.c6FatalHeal'),
          }),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
