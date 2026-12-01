import type { TravelerFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterSheetKey } from '@genshin-optimizer/gi/consts'
import type { Data } from '@genshin-optimizer/gi/wr'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../SheetUtil'
import type { IDocumentHeader } from '../../sheet'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type {
  TalentSheetElement,
  TalentSheetElementKey,
} from '../ICharacterSheet.d'

export function travelerSheet<E extends { data: Data }>(
  key: CharacterSheetKey,
  f: TravelerFormulas<E>,
  talentFunc: (
    key: CharacterSheetKey,
    element: E
  ) => Partial<Record<TalentSheetElementKey, TalentSheetElement>>
) {
  const [, ch] = trans('char', 'Traveler')
  const {
    allEleConds,
    bonusCanned_base_atk,
    bonusSkirk1_base_atk,
    bonusSkirk2_eleMas,
    bonusSkirk3_base_hp,
    condBonusCanned,
    condBonusCannedPath,
    condBonusSkirk1,
    condBonusSkirk1Path,
    condBonusSkirk2,
    condBonusSkirk2Path,
    condBonusSkirk3,
    condBonusSkirk3Path,
    condLockedPassive,
    condLockedPassivePath,
    data,
    dm,
    dmgFormulas,
  } = f
  const talent = talentFunc(key, f.element)
  const ct = charTemplates(key)

  talent.auto = ct.talentTem('auto', [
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
          node: infoMut(dmgFormulas.plunging['dmg'], {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['low'], {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['high'], {
            name: stg('plunging.high'),
          }),
        },
      ],
    },
  ])

  const fakeHeader = {
    action: {
      props: {
        children: {
          props: {
            key18: 'passive',
          },
        },
      },
    },
  } as IDocumentHeader
  talent.passive = {
    name: ch('questBonusTitle'),
    img: '',
    sections: [
      {
        header: fakeHeader,
        value: condBonusCanned,
        path: condBonusCannedPath,
        name: ch('bonusCanned'),
        states: {
          on: {
            fields: [
              {
                node: bonusCanned_base_atk,
              },
            ],
          },
        },
      },
      {
        header: fakeHeader,
        value: condBonusSkirk1,
        path: condBonusSkirk1Path,
        name: ch('bonusSkirk1'),
        states: {
          on: {
            fields: [
              {
                node: bonusSkirk1_base_atk,
              },
            ],
          },
        },
      },
      {
        header: fakeHeader,
        value: condBonusSkirk2,
        path: condBonusSkirk2Path,
        name: ch('bonusSkirk2'),
        states: {
          on: {
            fields: [
              {
                node: bonusSkirk2_eleMas,
              },
            ],
          },
        },
      },
      {
        header: fakeHeader,
        value: condBonusSkirk3,
        path: condBonusSkirk3Path,
        name: ch('bonusSkirk3'),
        states: {
          on: {
            fields: [
              {
                node: bonusSkirk3_base_hp,
              },
            ],
          },
        },
      },
    ],
  }

  // Insert after the passive text, but before any other element-specific stuff
  talent.lockedPassive?.sections.splice(
    1,
    0,
    ct.condTem('lockedPassive', {
      path: condLockedPassivePath,
      value: condLockedPassive,
      name: ch('lockedPassiveCond'),
      teamBuff: true,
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
    ...Object.entries(allEleConds).map(([ele, { path, value, buff }]) =>
      ct.condTem('lockedPassive', {
        path,
        value,
        canShow: equal(condLockedPassive, 'on', 1),
        name: ch(`resonance.${ele}`),
        states: {
          on: {
            fields: [
              {
                node: buff,
              },
            ],
          },
        },
      })
    )
  )

  return new CharacterSheet(talent, data)
}
