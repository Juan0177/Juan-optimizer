import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterBurstCritRate_,
  afterBurstEleMas,
  afterBurstEnerRech_,
  afterReactAtk_,
  afterRecastInfusion,
  c1Thunderbrand_electro_dmg_,
  c4Thunderbrand_burst_dmg_disp,
  c4Thunderbrand_charged_dmg_,
  c4Thunderbrand_normal_dmg_,
  c4Thunderbrand_skill_dmg_disp,
  c6CritDMG_,
  c6Electro_dmg_,
  condAfterBurst,
  condAfterBurstPath,
  condAfterReact,
  condAfterReactPath,
  condAfterRecast,
  condAfterRecastPath,
  condC1Thunderbrand,
  condC1ThunderbrandPath,
  condC4Thunderbrand,
  condC4ThunderbrandPath,
  condC6Stack,
  condC6StackPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  en,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Keqing

const ct = charTemplates(key, en.isEnlightened)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 4 ? 0 : -1)}`),
          textSuffix: i === 3 ? '(1)' : i === 4 ? '(2)' : '',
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
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(2)',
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
          node: infoMut(dmgFormulas.skill.stiletto, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.slash, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thunderclap, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, {
            name: ct.ch('c1DMG'),
          }),
        },
      ],
    }),
    ct.condTem('passive1', {
      value: condAfterRecast,
      path: condAfterRecastPath,
      name: ct.ch('recast'),
      states: {
        afterRecast: {
          fields: [
            {
              canShow: (data) =>
                data.get(afterRecastInfusion).value === elementKey,
              text: (
                <ColorText color="electro">{st('infusion.electro')}</ColorText>
              ),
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
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.initial, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.slash, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.final, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('passive2', {
      value: condAfterBurst,
      path: condAfterBurstPath,
      name: st('afterUse.burst'),
      states: {
        afterBurst: {
          fields: [
            {
              node: afterBurstCritRate_,
            },
            {
              node: afterBurstEnerRech_,
            },
            {
              node: afterBurstEleMas,
            },
          ],
        },
      },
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
          text: ct.ch('enlightened.thunderbrand'),
          value: dm.lockedPassive.thunderbrandDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.lockedPassive.starslashDmg, {
            name: ct.ch('enlightened.starslashDmg'),
          }),
        },
      ],
    }),
    ct.fieldsTem('lockedPassive', {
      canShow: equal(en.isEnlightened, 1, en.grandAccord),
      fields: [
        { text: st('enlightened.grandAccordCond') },
        {
          text: ct.ch('enlightened.autoMult'),
          value: dm.lockedPassive.autoMult * 100,
          unit: '%',
        },
        {
          text: ct.ch('enlightened.skillBurstMult'),
          value: dm.lockedPassive.skillBurstMult * 100,
          unit: '%',
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1Thunderbrand,
      path: condC1ThunderbrandPath,
      canShow: equal(en.isEnlightened, 1, 1),
      name: ct.ch('enlightened.c1Thunderbrand'),
      states: {
        on: {
          fields: [
            { node: c1Thunderbrand_electro_dmg_ },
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
    ct.fieldsTem('constellation2', {
      canShow: equal(en.isEnlightened, 1, 1),
      fields: [
        {
          node: infoMut(dmgFormulas.lockedPassive.starslashDmg, {
            name: ct.ch('enlightened.starslashDmg'),
          }),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condAfterReact,
      path: condAfterReactPath,
      name: st('elementalReaction.electro'),
      states: {
        afterReact: {
          fields: [
            {
              node: afterReactAtk_,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4Thunderbrand,
      path: condC4ThunderbrandPath,
      teamBuff: true,
      canShow: equal(en.isEnlightened, 1, 1),
      name: ct.ch('enlightened.c4Thunderbrand'),
      states: {
        on: {
          fields: [
            { node: c4Thunderbrand_normal_dmg_ },
            { node: c4Thunderbrand_charged_dmg_ },
            {
              node: infoMut(
                { ...c4Thunderbrand_skill_dmg_disp },
                { path: 'skill_dmg_', isTeamBuff: true }
              ),
            },
            {
              node: infoMut(
                { ...c4Thunderbrand_burst_dmg_disp },
                { path: 'burst_dmg_', isTeamBuff: true }
              ),
            },
            {
              text: stg('duration'),
              value: dm.constellation4.thunderbrandDuration,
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
      value: condC6Stack,
      path: condC6StackPath,
      name: st('hitOp.normalChargedSkillBurst'),
      states: objKeyMap(range(1, 4), (i) => ({
        name: st('stack', { count: i }),
        fields: [
          {
            node: c6Electro_dmg_,
          },
          {
            node: c6CritDMG_,
          },
        ],
      })),
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
