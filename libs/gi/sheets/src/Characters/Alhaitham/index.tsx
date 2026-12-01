import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a4_burst_dmg_,
  a4_skill_dmg_,
  burstC5,
  c2DebateStacks_eleMas,
  c4MirrorsConsumed_eleMasDisp,
  c4MirrorsGenerated_dendro_dmg_,
  c6ExcessMirror_critDMG_,
  c6ExcessMirror_critRate_,
  condDebateStacks,
  condDebateStacksPath,
  condExcessMirror,
  condExcessMirrorPath,
  condMirrorsConsumed,
  condMirrorsConsumedPath,
  condWithMirrors,
  condWithMirrorsPath,
  data,
  debateStacksArr,
  dm,
  dmgFormulas,
  elementKey,
  key,
  mirrorsConsumedArr,
  skillC3,
} = characterFormulas.Alhaitham

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.rushDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.atkInterval,
          unit: 's',
          fixed: 1,
        },
        {
          node: infoMut(dmgFormulas.skill.mirrorDmg1, {
            name: ct.ch('projectionDmg'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.mirrorRemovalInterval,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condWithMirrorsPath,
      value: condWithMirrors,
      name: ct.ch('withMirrors'),
      states: {
        on: {
          fields: [
            {
              text: st('infusion.dendro'),
              variant: elementKey,
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(a4_skill_dmg_, {
            name: ct.ch('projectionAttack_dmg_'),
          }),
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.instanceDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        ...dm.burst.attackInstances.map((instances, i) => ({
          text: ct.chg(`burst.skillParams.${i + 1}`),
          value: instances,
        })),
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
    ct.headerTem('passive2', {
      fields: [
        {
          node: a4_burst_dmg_,
        },
      ],
    }),
    ct.condTem('constellation4', {
      path: condMirrorsConsumedPath,
      value: condMirrorsConsumed,
      teamBuff: true,
      name: ct.ch('mirrorsConsumed'),
      states: objKeyMap(mirrorsConsumedArr, (count) => ({
        name: `${count}`,
        fields: [
          {
            node: c4MirrorsConsumed_eleMasDisp,
          },
          {
            node: c4MirrorsGenerated_dendro_dmg_,
          },
          {
            text: stg('duration'),
            value: dm.constellation4.eleMasDuration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condDebateStacksPath,
      value: condDebateStacks,
      name: ct.ch('debateStacks'),
      teamBuff: true, // For Nahida A1
      states: objKeyMap(debateStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [{ node: c2DebateStacks_eleMas }],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condExcessMirrorPath,
      value: condExcessMirror,
      name: ct.ch('excessMirror'),
      states: {
        on: {
          fields: [
            {
              node: c6ExcessMirror_critRate_,
            },
            {
              node: c6ExcessMirror_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
