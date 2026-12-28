import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  accord_burst_dmgInc,
  c2_all_dmg_disp,
  c4_burst_dmg_,
  c4_hp_,
  c6_critDMG_disp,
  condC1TwoSteles,
  condC1TwoStelesPath,
  condC4AfterBurst,
  condC4AfterBurstPath,
  condEmpyreanHit,
  condEmpyreanHitPath,
  condLithicUnity,
  condLithicUnityPath,
  condP1,
  condP1Path,
  condSkill,
  condSkillPath,
  data,
  dm,
  dmgFormulas,
  en,
  grandAccord_hp_disp,
  key,
  nodeC3,
  nodeC5,
  nodeP1,
  nodesEmpyrean,
  nodesSkill,
  p4BurstDmgInc,
  p4ChargedDmgInc,
  p4PlungingDmgInc,
  p4SKillDmgInc,
  p4normalDmgInc,
} = characterFormulas.Zhongli

const ct = charTemplates(key, en.isEnlightened)
const lithicUnity = {
  path: condLithicUnityPath,
  value: condLithicUnity,
  teamBuff: true,
  canShow: en.accord,
  name: ct.ch('enlightened.lithicUnity'),
}

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 4 ? 4 : undefined,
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
          node: infoMut(dmgFormulas.skill.stele, {
            name: ct.ch('skill.stele'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.resonance, {
            name: ct.ch('skill.resonance'),
          }),
        },
        {
          text: ct.ch('skill.maxStele'),
          value: (data) => (data.get(input.constellation).value >= 1 ? 2 : 1),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDMG, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          text: stg('press.cd'),
          value: dm.skill.pressCD,
          unit: 's',
        },
        {
          text: stg('hold.cd'),
          value: dm.skill.holdCD,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.shileDuration,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkill,
      path: condSkillPath,
      teamBuff: true,
      name: ct.ch('skill.nearShield'),
      states: {
        on: {
          fields: Object.values(nodesSkill).map((node) => ({ node })),
        },
      },
    }),
    ct.condTem('passive1', {
      value: condP1,
      path: condP1Path,
      teamBuff: true,
      name: ct.ch('p1cond'),
      states: objKeyMap(range(1, 5), (i) => ({
        name: st('stack', { count: i }),
        fields: [{ node: nodeP1 }],
      })),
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
          text: ct.chg('burst.skillParams.1'),
          value: (data) =>
            data.get(input.constellation).value < 4
              ? dm.burst.duration[data.get(input.total.burstIndex).value]
              : `${
                  dm.burst.duration[data.get(input.total.burstIndex).value]
                }s + ${dm.constellation4.durationInc}`,
          fixed: 1,
          unit: 's',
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
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: p4normalDmgInc,
        },
        {
          node: p4ChargedDmgInc,
        },
        {
          node: p4PlungingDmgInc,
        },
        {
          node: p4SKillDmgInc,
        },
        {
          node: p4BurstDmgInc,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'both', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.accord,
      fields: [
        { text: st('enlightened.accord') },
        { node: accord_burst_dmgInc },
        {
          node: infoMut(dmgFormulas.lockedPassive.empyreanDmg, {
            name: ct.ch('enlightened.empyreanDmg'),
          }),
        },
        {
          text: st('triggerCD'),
          value: dm.lockedPassive.empyreanCd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('lockedPassive', {
      path: condEmpyreanHitPath,
      value: condEmpyreanHit,
      teamBuff: true,
      canShow: en.accord,
      name: ct.ch('enlightened.empyreanHit'),
      states: {
        on: {
          fields: [
            ...Object.values(nodesEmpyrean).map((node) => ({ node })),
            {
              text: stg('duration'),
              value: dm.lockedPassive.enemyResDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.isEnlightened, 1, en.grandAccord),
      teamBuff: true,
      fields: [
        { text: st('enlightened.grandAccordCond') },
        { text: st('enlightened.partyMembers') },
        { node: grandAccord_hp_disp },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1TwoStelesPath,
      value: condC1TwoSteles,
      canShow: en.accord,
      name: ct.ch('enlightened.c1TwoSteles'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('enlightened.empyreanMult'),
              value: dm.constellation1.twoStelesMult * 100,
              unit: '%',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      ...lithicUnity,
      states: {
        on: {
          fields: [
            { text: ct.ch('enlightened.lithicUnityFor') },
            { node: c2_all_dmg_disp },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      canShow: equal(en.isEnlightened, 1, 1),
      fields: [{ node: c4_burst_dmg_ }],
    }),
    ct.condTem('constellation4', {
      path: condC4AfterBurstPath,
      value: condC4AfterBurst,
      canShow: equal(en.isEnlightened, 1, 1),
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            { node: c4_hp_ },
            {
              text: stg('duration'),
              value: dm.constellation4.hpDuration,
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
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: ct.ch('c6heal'),
          }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      ...lithicUnity,
      states: {
        on: {
          fields: [
            { text: ct.ch('enlightened.lithicUnityFor') },
            { node: c6_critDMG_disp },
          ],
        },
      },
    }),
    ct.fieldsTem('constellation6', {
      canShow: greaterEq(input.constellation, 6, en.accord),
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.spearDmg, {
            name: ct.ch('enlightened.c6SpearDmg'),
          }),
        },
        {
          text: st('triggerCD'),
          value: dm.constellation6.spearCd,
          unit: 's',
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
