import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type {
  TeamOptEmptySlot,
  TeamOptPoolCauses,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { Box } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { mainStatCaption } from './format'

export const slotNames: Record<ArtifactSlotKey, string> = {
  flower: 'Flower',
  plume: 'Plume',
  sands: 'Sands',
  goblet: 'Goblet',
  circlet: 'Circlet',
}

export const slotName = (slotKey: ArtifactSlotKey, t: TFunction) =>
  t(`teamOpt.slot.${slotKey}`, slotNames[slotKey])

/** "A, B and C" ("A, B or C"), as the language has it */
export const listOf = (
  items: readonly string[],
  language: string | undefined,
  type: 'conjunction' | 'disjunction' = 'conjunction'
) => new Intl.ListFormat(htmlLang(language || 'en'), { type }).format(items)

/** What a piece of the slot must be: "ER Sands" */
const pieceOf = (
  { slotKey, mainStatKeys }: Pick<TeamOptEmptySlot, 'slotKey' | 'mainStatKeys'>,
  t: TFunction
) =>
  mainStatKeys?.length
    ? t('teamOpt.run.slotMainStats', {
        defaultValue: '{{stats}} {{slot}}',
        stats: mainStatKeys.map((key) => mainStatCaption(key, t)).join('/'),
        slot: slotName(slotKey, t),
      })
    : slotName(slotKey, t)

/** …and its level: "at +16 or above" */
const levelsOf = (
  { levelLow, levelHigh }: Pick<TeamOptEmptySlot, 'levelLow' | 'levelHigh'>,
  t: TFunction
) =>
  levelLow === levelHigh
    ? t('teamOpt.run.slotLevel', {
        defaultValue: 'at +{{level}}',
        level: levelLow,
      })
    : levelHigh < 20
      ? t('teamOpt.run.slotLevels', {
          defaultValue: 'at +{{low}} to +{{high}}',
          low: levelLow,
          high: levelHigh,
        })
      : levelLow > 0
        ? t('teamOpt.run.slotLevelLow', {
            defaultValue: 'at +{{level}} or above',
            level: levelLow,
          })
        : t('teamOpt.run.slotAnyLevel', 'at any level')

const byKey = <T,>(items: readonly T[], keyOf: (item: T) => string) => {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.values()]
}

/** A run without a result: these members have a slot no artifact they may use fills */
export function SlotsUnfilled({
  slots,
  crowded = [],
}: {
  slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>
  crowded?: TeamOptPoolCauses['crowded']
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const language = i18n?.language
  const levels = Object.values(slots).flat()[0]
  const members = Object.entries(slots).map(([characterKey, empty]) => ({
    name: t(
      `charNames_gen:${charKeyToLocGenderedCharKey(characterKey as CharacterKey, gender)}`
    ) as string,
    none: (empty ?? []).filter((s) => !s.held),
    held: (empty ?? []).filter(
      (s) => s.held && !crowded.some((c) => c.slotKey === s.slotKey)
    ),
  }))
  // (with the main stats those left without one are limited to)
  const crowdedPiece = (slotKey: ArtifactSlotKey) =>
    pieceOf(
      Object.values(slots)
        .flat()
        .find((s) => s.slotKey === slotKey) ?? { slotKey },
      t
    )
  // (members without the same pieces on one line)
  const lines = [
    ...byKey(
      members.flatMap(({ name, none }) =>
        byKey(none, (s) => levelsOf(s, t)).map((same) => ({
          name,
          // (with nothing for any slot, which main stats they need says no more)
          pieces:
            same.length === allArtifactSlotKeys.length
              ? []
              : same.map((s) => pieceOf(s, t)),
          levels: levelsOf(same[0], t),
        }))
      ),
      ({ pieces, levels }) => `${pieces.join()} ${levels}`
    ).map((same) => {
      const [{ pieces, levels }] = same
      const name = listOf(
        same.map(({ name }) => name),
        language
      )
      return pieces.length
        ? t('teamOpt.run.slotUnfilled', {
            defaultValue: 'No {{piece}} {{levels}} for {{name}}.',
            piece: listOf(pieces, language, 'disjunction'),
            levels,
            name,
          })
        : t('teamOpt.run.noArtifacts', {
            defaultValue: 'No free artifacts {{levels}} for {{name}}.',
            levels,
            name,
          })
    }),
    ...byKey(crowded, (c) => `${c.pieces}/${c.members}`).map((same) =>
      t('teamOpt.run.slotCrowded', {
        defaultValue:
          '{{slots}}: only {{count}} {{levels}} for {{members}} members.',
        slots: listOf(
          same.map((c) => crowdedPiece(c.slotKey)),
          language
        ),
        count: same[0].pieces,
        levels: levels ? levelsOf(levels, t) : '',
        members: same[0].members,
      })
    ),
    ...members.flatMap(({ name, held }) =>
      held.map((slot) =>
        t('teamOpt.run.slotHeld', {
          defaultValue:
            'Every {{piece}} {{levels}} is in another member’s build: none is left for {{name}}.',
          piece: pieceOf(slot, t),
          levels: levelsOf(slot, t),
          name,
        })
      )
    ),
  ]
  return (
    <>
      {lines.map((text, i) => (
        <Box key={text}>
          {text}
          {i === lines.length - 1 && (
            <>
              {' '}
              <InfoTooltipInline
                title={t(
                  'teamOpt.run.slotUnfilledWhy',
                  'Every optimized member gets a piece in each slot. The search takes the main stats ticked on its Optimize tab, at the inventory’s artifact levels, without excluded artifacts or other characters’ ones unless the inventory settings allow them. Allow more, or keep that member’s build.'
                )}
              />
            </>
          )}
        </Box>
      ))}
    </>
  )
}
