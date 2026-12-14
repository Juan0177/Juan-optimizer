import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a4Ele_dmg_disp,
  c4_enemyDmgTaken_,
  burstRampMult_,
  burstRampStacks,
  c1FieldBloom_dmg_disp,
  c2Discernment_atk_,
  c6Crit_critDMG_disp,
  condA1,
  condA1Path,
  condA4,
  condA4Path,
  condBurstRamp,
  condBurstRampPath,
  condC1,
  condC1Field,
  condC1FieldPath,
  condC1Path,
  condC2Discernment,
  condC2DiscernmentPath,
  condC4,
  condC4Path,
  condC6Crit,
  condC6CritPath,
  cryo_dmg_disp,
  cryo_enemyRes_,
  data,
  dm,
  dmgFormulas,
  en,
  grandAccord_critDMG_,
  key,
  nodeC3,
  nodeC5,
  oneCryo,
  twoCryo,
} = characterFormulas.Ganyu

const ct = charTemplates(key, en.isEnlightened)
const enOneCryo = equal(en.isEnlightened, 1, oneCryo)
const enTwoCryo = equal(en.isEnlightened, 1, twoCryo)
const accordOneCryo = equal(en.accord, 1, oneCryo)
const accordTwoCryo = equal(en.accord, 1, twoCryo)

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.frostflake, {
            name: ct.chg('auto.skillParams.8'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.frostflakeBloom, {
            name: ct.chg('auto.skillParams.9'),
          }),
        },
      ],
    },
    ct.condTem('passive1', {
      value: condA1,
      path: condA1Path,
      name: ct.ch('a1.condName'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('a1.critRateInc'),
              value: dm.passive1.critRateInc * 100,
              unit: '%',
            },
            {
              text: stg('duration'),
              value: `${dm.passive1.duration}s`,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: ct.ch('c1.condName'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: cryo_enemyRes_,
            },
            {
              text: stg('duration'),
              value: `${dm.constellation1.duration}s`,
            },
          ],
        },
      },
    }),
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
          node: infoMut(dmgFormulas.skill.inheritedHp, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: `${dm.skill.duration}s`,
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: `${dm.skill.cd}s`,
        },
        {
          canShow: (data) =>
            data.get(input.constellation).value >= 2 ||
            !!data.get(en.accord).value,
          text: st('charges'),
          value: (data) =>
            1 +
            (data.get(input.constellation).value >= 2 ? 1 : 0) +
            (data.get(en.accord).value ? 1 : 0),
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
          canShow: (data) => !!data.get(enOneCryo).value,
          node: infoMut(dmgFormulas.burst.giantDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: `${dm.burst.duration}s`,
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: `${dm.burst.cd}s`,
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
    ct.condTem('burst', {
      value: condBurstRamp,
      path: condBurstRampPath,
      canShow: enTwoCryo,
      name: ct.ch('enlightened.rampCond'),
      states: Object.fromEntries(
        burstRampStacks.map((i) => [
          i,
          {
            name: st('seconds', { count: i * 3 }),
            fields: [
              {
                node: infoMut(burstRampMult_, {
                  name: ct.ch('enlightened.rampMult'),
                }),
              },
            ],
          },
        ])
      ),
    }),
    ct.condTem('passive2', {
      value: condA4,
      path: condA4Path,
      teamBuff: true,
      name: st('activeCharField'),
      states: {
        on: {
          fields: [
            {
              node: cryo_dmg_disp,
            },
            {
              canShow: (data) => !!data.get(en.isEnlightened).value,
              node: infoMut(
                { ...a4Ele_dmg_disp },
                { name: ct.ch('enlightened.a4EleDmg'), unit: '%' }
              ),
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: st('opponentsField'),
      states: Object.fromEntries(
        range(1, 5).map((i) => [
          i,
          {
            name: st('seconds', { count: (i - 1) * 3 }),
            fields: [
              { node: c4_enemyDmgTaken_ },
              { text: ct.ch('c4.lingerDuration'), value: 3, unit: 's' },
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
      text: st('enlightened.accord'),
      fields: [
        { text: st('addlCharges'), value: 1 },
        {
          canShow: (data) => !!data.get(accordOneCryo).value,
          node: infoMut(dmgFormulas.lockedPassive.lotusBloom, {
            name: ct.ch('enlightened.lotusBloom'),
          }),
        },
        {
          canShow: (data) => !!data.get(accordTwoCryo).value,
          node: infoMut(dmgFormulas.lockedPassive.codexBloom, {
            name: ct.ch('enlightened.codexBloom'),
          }),
        },
        {
          canShow: (data) => !!data.get(accordTwoCryo).value,
          text: ct.ch('enlightened.codexStacks'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? dm.constellation2.codexStacks
              : dm.lockedPassive.codexStacks,
        },
      ],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.grandAccord, 1, en.isEnlightened),
      fields: [{ node: grandAccord_critDMG_ }],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1Field,
      path: condC1FieldPath,
      canShow: en.isEnlightened,
      name: st('opponentsField'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(
                { ...c1FieldBloom_dmg_disp },
                { name: ct.ch('enlightened.c1BloomDmg') }
              ),
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          text: st('addlCharges'),
          value: 1,
        },
      ],
    }),
    ct.condTem('constellation2', {
      value: condC2Discernment,
      path: condC2DiscernmentPath,
      canShow: en.accord,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            { node: c2Discernment_atk_ },
            {
              text: stg('duration'),
              value: dm.constellation2.atkDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6Crit,
      path: condC6CritPath,
      canShow: en.accord,
      name: ct.ch('enlightened.c6Cond'),
      states: {
        on: {
          fields: [{ node: c6Crit_critDMG_disp }],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
