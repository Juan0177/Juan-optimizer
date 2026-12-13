import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1Stacks,
  a4Ele_dmg_Disp,
  burstC5,
  c1Atk_,
  c1Duration,
  c1PanoramaAtk_,
  c1StacksArr,
  c4_enemyDefRed_,
  c6_critDMG_Disp,
  c6_normal_dmgInc,
  c6NormalHits,
  cleansingAtk,
  cleansingDuration,
  cleansingMaxStacks,
  cleansing_burst_dmgIncDisp,
  cleansing_charged_dmgIncDisp,
  cleansing_normal_dmgIncDisp,
  cleansing_plunging_dmgIncDisp,
  cleansing_skill_dmgIncDisp,
  condA4,
  condA4Path,
  condC1,
  condC1Path,
  condC4,
  condC4Path,
  condC6Burst,
  condC6BurstPath,
  condC6Crit,
  condC6CritPath,
  condCleansing,
  condCleansingPath,
  data,
  dm,
  dmgFormulas,
  en,
  enigmaInterval,
  grandAccordAtk_Disp,
  key,
  lotusTriggerCd,
  pavilionTriggerCd,
  skillC3,
  zitherInterval,
} = characterFormulas.Pingmo

const ct = charTemplates(key, en.isEnlightened)

const seconds = (text: ReturnType<typeof ct.ch>, node: NumNode) => ({
  text,
  value: (data: UIData) => data.get(node).value,
  fixed: 1,
  unit: 's',
})

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 3 : undefined,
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.duration,
          unit: 's',
        },
        seconds(ct.chg('skill.skillParams.5'), enigmaInterval),
        seconds(ct.ch('lotusCd'), lotusTriggerCd),
        seconds(ct.ch('pavilionCd'), pavilionTriggerCd),
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condCleansingPath,
      value: condCleansing,
      teamBuff: true,
      name: ct.ch('cleansingCond'),
      states: {
        on: {
          fields: [
            { node: cleansing_normal_dmgIncDisp },
            { node: cleansing_charged_dmgIncDisp },
            { node: cleansing_plunging_dmgIncDisp },
            { node: cleansing_skill_dmgIncDisp },
            { node: cleansing_burst_dmgIncDisp },
            {
              text: ct.chg('skill.skillParams.4'),
              value: (data: UIData) => data.get(cleansingAtk).value,
              fixed: 0,
            },
            { text: st('maxStacks'), value: cleansingMaxStacks },
            { text: stg('duration'), value: cleansingDuration, unit: 's' },
          ],
        },
      },
    }),
    { text: ct.ch('cleansingReceivers') },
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
          node: infoMut(dmgFormulas.burst.lotusDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.pavilionDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.zitherDmg, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        seconds(ct.chg('burst.skillParams.4'), zitherInterval),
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
    ct.fieldsTem('passive1', {
      fields: [
        {
          text: ct.ch('a1Stacks'),
          value: (data: UIData) => data.get(a1Stacks).value,
        },
        seconds(ct.chg('skill.skillParams.5'), enigmaInterval),
        seconds(ct.chg('burst.skillParams.4'), zitherInterval),
        seconds(ct.ch('lotusCd'), lotusTriggerCd),
        seconds(ct.ch('pavilionCd'), pavilionTriggerCd),
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4Path,
      value: condA4,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            ...Object.values(a4Ele_dmg_Disp).map((node) => ({ node })),
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'both', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.isEnlightened,
      fields: [
        { text: st('enlightened.accord') },
        { text: ct.ch('accordCleansing') },
      ],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: en.grandAccord,
      fields: [{ node: grandAccordAtk_Disp }],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: ct.chg('skill.skillParams.4'),
          value: (data: UIData) => data.get(cleansingAtk).value,
          fixed: 0,
        },
      ],
    }),
    ct.condTem('constellation1', {
      path: condC1Path,
      value: condC1,
      name: ct.ch('c1Cond'),
      states: objKeyMap(c1StacksArr, (i) => ({
        name: st('stack', { count: i }),
        fields: [
          { node: c1Atk_ },
          { text: stg('duration'), value: c1Duration, unit: 's' },
        ],
      })),
    }),
    ct.condTem('constellation1', {
      path: condA4Path,
      value: condA4,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [{ node: c1PanoramaAtk_ }],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4Path,
      value: condC4,
      teamBuff: true,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            { node: c4_enemyDefRed_ },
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
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condC6CritPath,
      value: condC6Crit,
      teamBuff: true,
      name: ct.ch('c6CritCond'),
      states: {
        on: {
          fields: [
            { node: c6_critDMG_Disp },
            {
              text: stg('duration'),
              value: dm.constellation6.critDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      path: condC6BurstPath,
      value: condC6Burst,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              text: <ColorText color="hydro">{st('infusion.hydro')}</ColorText>,
            },
            { node: c6_normal_dmgInc },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            { text: ct.ch('c6Hits'), value: c6NormalHits },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
