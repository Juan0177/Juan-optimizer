import { ColorText } from '@genshin-optimizer/common/ui'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1BurstStackArr,
  a4SkillStackArr,
  a1HitStackArr,
  all_dmg_,
  c2_critDMG_,
  c2_enerRech_,
  c1_atk_,
  c2CritStackArr,
  c4_dmgRed_,
  c4BelowHP_def_,
  charged_dmg_,
  condA1BurstStack,
  condA1BurstStackPath,
  condA1HitStack,
  condA1HitStackPath,
  condA4SkillStack,
  condA4SkillStackPath,
  condC1Feathered,
  condC1FeatheredPath,
  condC2CritStack,
  condC2CritStackPath,
  condC2OffField,
  condC2OffFieldPath,
  condC4BelowHP,
  condC4BelowHPPath,
  condInBurst,
  condInBurstPath,
  data,
  dm,
  dmgFormulas,
  en,
  key,
  nodeC3,
  nodeC5,
  normal_dmg_,
  plunging_dmg_,
  skill_dmg_,
} = characterFormulas.Xiao

const ct = charTemplates(key, en.isEnlightened)
const lifeDrain = subscript(input.total.burstIndex, dm.burst.drain)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 0 ? 2 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg1, {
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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          text: st('charges'),
          value: (data) => (data.get(input.constellation).value >= 1 ? 3 : 2),
        },
      ],
    },
    ct.condTem('passive2', {
      // A4
      path: condA4SkillStackPath,
      value: condA4SkillStack,
      name: ct.ch('skillStack'),
      states: Object.fromEntries(
        a4SkillStackArr.map((i) => [
          i,
          {
            name: st('uses', { count: i }),
            fields: [{ node: skill_dmg_ }],
          },
        ])
      ),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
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
      path: condInBurstPath,
      value: condInBurst,
      name: ct.ch('burst.inBurst'),
      states: {
        inBurst: {
          fields: [
            {
              text: <ColorText color="anemo">{st('infusion.anemo')}</ColorText>,
            },
            {
              node: normal_dmg_,
            },
            {
              node: charged_dmg_,
            },
            {
              node: plunging_dmg_,
            },
            {
              text: st('attackAoeInc'),
            },
            {
              text: ct.ch('burst.incJump'),
            },
            {
              node: infoMut(lifeDrain, {
                name: ct.ch('burst.lifeDrain_'),
                textSuffix: ct.ch('burst.currentHPPerSec'),
                unit: '%',
              }),
            },
            {
              text: stg('duration'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      // A1
      path: condA1BurstStackPath,
      value: condA1BurstStack,
      name: ct.ch('burst.stack'),
      canShow: equal('inBurst', condInBurst, 1),
      states: Object.fromEntries(
        a1BurstStackArr.map((i) => [
          i,
          {
            name: st('seconds', { count: i * 3 }),
            fields: [{ node: all_dmg_ }],
          },
        ])
      ),
    }),
    ct.condTem('passive1', {
      path: condA1HitStackPath,
      value: condA1HitStack,
      name: ct.ch('enlightened.a1HitStack'),
      canShow: equal('inBurst', condInBurst, equal(en.isEnlightened, 1, 1)),
      states: Object.fromEntries(
        a1HitStackArr.map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              { node: all_dmg_ },
              {
                text: st('triggerCD'),
                value: dm.passive1.hitCd,
                unit: 's',
              },
            ],
          },
        ])
      ),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'yang', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.accord,
      fields: [
        { text: st('enlightened.accord') },
        {
          text: ct.ch('enlightened.impactMult'),
          value: dm.lockedPassive.impactMult * 100,
          unit: '%',
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.featheredDmg, {
            name: ct.ch('enlightened.featheredDmg'),
          }),
        },
        {
          text: ct.ch('enlightened.featheredStacks'),
          value: dm.lockedPassive.featheredStacks,
        },
        {
          text: stg('duration'),
          value: dm.lockedPassive.featheredDuration,
          unit: 's',
        },
      ],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.isEnlightened, 1, en.grandAccord),
      fields: [
        { text: st('enlightened.grandAccordCond') },
        {
          text: ct.ch('enlightened.grandAccordEnergy'),
          value: dm.lockedPassive.grandAccordEnergy,
        },
      ],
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
    ct.fieldsTem('constellation1', {
      canShow: en.accord,
      fields: [
        {
          text: ct.ch('enlightened.c1Energy'),
          value: dm.constellation1.energy,
        },
        {
          text: stg('cd'),
          value: dm.constellation1.cd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation1', {
      path: condC1FeatheredPath,
      value: condC1Feathered,
      canShow: en.accord,
      name: ct.ch('enlightened.c1Feathered'),
      states: {
        on: {
          fields: [
            { node: c1_atk_ },
            {
              text: stg('duration'),
              value: dm.constellation1.atkDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2OffField,
      path: condC2OffFieldPath,
      name: st('charOffField'),
      states: {
        on: {
          fields: [
            {
              node: c2_enerRech_,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      value: condC2CritStack,
      path: condC2CritStackPath,
      canShow: equal(en.isEnlightened, 1, 1),
      name: ct.ch('enlightened.c2Cond'),
      states: Object.fromEntries(
        c2CritStackArr.map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              { node: c2_critDMG_ },
              {
                text: stg('duration'),
                value: dm.constellation2.duration,
                unit: 's',
              },
            ],
          },
        ])
      ),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4BelowHPPath,
      value: condC4BelowHP,
      name: st('lessPercentHP', {
        percent: dm.constellation4.hpThresh * 100,
      }),
      states: {
        c4BelowHP: {
          fields: [{ node: c4BelowHP_def_ }],
        },
      },
    }),
    ct.fieldsTem('constellation4', {
      canShow: equal(en.isEnlightened, 1, equal('inBurst', condInBurst, 1)),
      fields: [{ node: c4_dmgRed_ }],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      canShow: greaterEq(input.constellation, 6, en.accord),
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.featheredDmg, {
            name: ct.ch('enlightened.c6FeatheredDmg'),
          }),
        },
      ],
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
