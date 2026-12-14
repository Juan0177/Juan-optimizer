import type { enlightened } from '@genshin-optimizer/engine/formulas'
import { betaKits } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { st, stg } from '../SheetUtil'
import type { DocumentSection } from '../sheet'
import type { ICharacterTemplate } from './charTemplates'
import type { TalentSheetElement } from './ICharacterSheet.d'

type Enlightened = ReturnType<typeof enlightened>

/**
 * The Enlightenment passive (lockedPassive) of a 7.4 Liyue kit: the quest switch, what the party
 * lacks for Accord, the Grand Accord switch (only with a pair of Enlightened members for it), then
 * the character's own Accord / Grand Accord sections. Absent from the released-only build (the kit
 * stays the live one there).
 */
export function enlightenedTalent(
  ct: ICharacterTemplate,
  key: CharacterKey,
  type: 'yang' | 'yin' | 'both',
  en: Enlightened,
  sections: DocumentSection[] = []
): TalentSheetElement | undefined {
  if (!betaKits) return undefined
  return ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: en.condEnlightenedPath,
      value: en.condEnlightened,
      teamBuff: true,
      name: st('enlightened.questDone'),
      states: {
        on: {
          fields: [
            {
              text: st(`enlightened.become.${type}`, {
                val: `$t(charNames_gen:${key})`,
              }),
            },
            { text: st('enlightened.talentEnhance') },
          ],
        },
      },
    }),
    ...(type === 'both'
      ? []
      : [
          ct.fieldsTem('lockedPassive', {
            canShow: en.noAccord,
            fields: [{ text: st(`enlightened.noAccord.${type}`) }],
          }),
        ]),
    ct.condTem('lockedPassive', {
      path: en.condGrandAccordPath,
      value: en.condGrandAccord,
      teamBuff: true,
      canShow: en.canGrandAccord,
      name: st('enlightened.grandAccordCond'),
      states: {
        on: {
          fields: [
            { text: st('enlightened.grandAccordParty') },
            { text: stg('duration'), value: 30, unit: 's' },
          ],
        },
      },
    }),
    ...sections,
  ])
}
