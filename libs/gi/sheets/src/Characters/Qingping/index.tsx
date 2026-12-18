import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1AvgArr,
  a1Buffs,
  a1Conds,
  a1GrandAccordDisp,
  a1MaxStacksNode,
  a1StackArr,
  a1Types,
  a4_dmgInc,
  blackStone_dmgInc,
  burstC5,
  burstWhiteStones,
  c2Capture_dmg_,
  c2StackArr,
  condA1Avg,
  condA1AvgPath,
  condC2Stacks,
  condC2StacksPath,
  data,
  dm,
  dmgFormulas,
  en,
  grandAccordShare,
  key,
  skillC3,
  stonesPerCapture,
} = characterFormulas.Qingping

const ct = charTemplates(key, en.isEnlightened)

const a1CondNames = {
  all_dmg_: 'a1DmgCond',
  critRate_: 'a1CritRateCond',
  enerRech_: 'a1EnerRechCond',
} as const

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
          value: dm.charged.stam,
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
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.captureDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(blackStone_dmgInc, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.captureBlackDmg, {
            name: ct.ch('captureBlackDmg'),
          }),
        },
        {
          text: ct.ch('stonesPerCapture'),
          value: stonesPerCapture,
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.activeInterval,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.offFieldInterval,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: (data) =>
            dm.skill.duration +
            (data.get(input.constellation).value >= 1
              ? dm.constellation1.durationExt
              : 0),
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(burstWhiteStones, {
            name: ct.chg('burst.skillParams.1'),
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
  ]),

  passive1: ct.talentTem('passive1', [
    ...a1Types.map((type) =>
      ct.condTem('passive1', {
        path: a1Conds[type][0],
        value: a1Conds[type][1],
        teamBuff: true,
        name: ct.ch(a1CondNames[type]),
        states: (data) =>
          objKeyMap(
            a1StackArr.filter((n) => n <= data.get(a1MaxStacksNode).value),
            (n) => ({
              name: st('stack', { count: n }),
              fields: [
                { node: a1Buffs[type] },
                { node: a1GrandAccordDisp[type] },
              ],
            })
          ),
      })
    ),
    ct.condTem('passive1', {
      path: condA1AvgPath,
      value: condA1Avg,
      teamBuff: true,
      name: ct.ch('a1AvgCond'),
      states: (data) =>
        objKeyMap(
          a1AvgArr.filter(
            (n) => n <= data.get(a1MaxStacksNode).value * a1Types.length
          ),
          (n) => ({
            name: ct.ch('a1Stone', { count: n }),
            fields: a1Types.flatMap((type) => [
              { node: a1Buffs[type] },
              { node: a1GrandAccordDisp[type] },
            ]),
          })
        ),
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: infoMut(a4_dmgInc, { name: ct.ch('a4DmgInc') }),
        },
        {
          node: infoMut(dmgFormulas.passive2.captureDmg, {
            name: ct.ch('a4CaptureDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive2.captureBlackDmg, {
            name: ct.ch('a4CaptureBlackDmg'),
          }),
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'yin', en, [
    {
      canShow: en.isEnlightened,
      fields: [
        {
          text: st('enlightened.accord'),
          canShow: (data) => data.get(en.accord).value === 1,
        },
        {
          text: ct.ch('a1MaxStacks'),
          value: (data) => data.get(a1MaxStacksNode).value,
        },
        {
          text: ct.ch('grandAccordShare'),
          value: grandAccordShare * 100,
          unit: '%',
        },
      ],
    },
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: ct.ch('c1Duration'),
          value: dm.constellation1.durationExt,
          unit: 's',
        },
        {
          text: ct.ch('c1Interval'),
          value: dm.constellation1.interval,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2StacksPath,
      value: condC2Stacks,
      name: ct.ch('c2Cond'),
      states: objKeyMap(c2StackArr, (n) => ({
        name: st('stack', { count: n }),
        fields: [
          {
            node: infoMut(c2Capture_dmg_, { name: ct.ch('c2CaptureDmg') }),
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          text: stg('energyRegen'),
          value: dm.constellation4.energy,
        },
        {
          text: stg('cd'),
          value: dm.constellation4.cd,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
