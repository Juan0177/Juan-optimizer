import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptEmptySlot } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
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

/** What a piece of the slot must be: "ER Sands at +16 or above" */
function slotRule(
  { slotKey, mainStatKeys, levelLow, levelHigh }: TeamOptEmptySlot,
  t: TFunction
) {
  const slot = t(`teamOpt.slot.${slotKey}`, slotNames[slotKey])
  const piece = mainStatKeys?.length
    ? t('teamOpt.run.slotMainStats', {
        defaultValue: '{{stats}} {{slot}}',
        stats: mainStatKeys.map((key) => mainStatCaption(key, t)).join('/'),
        slot,
      })
    : slot
  const levels =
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
  return { piece, levels }
}

/** A run without a result: these members have a slot no artifact they may use fills */
export function SlotsUnfilled({
  slots,
}: {
  slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const lines = Object.entries(slots).flatMap(([characterKey, empty]) => {
    const name = t(
      `charNames_gen:${charKeyToLocGenderedCharKey(characterKey as CharacterKey, gender)}`
    )
    return (empty ?? []).map((slot) => ({
      key: `${characterKey}:${slot.slotKey}`,
      text: slot.held
        ? t('teamOpt.run.slotHeld', {
            defaultValue:
              'Every {{piece}} {{levels}} is in another member’s build: none is left for {{name}}.',
            ...slotRule(slot, t),
            name,
          })
        : t('teamOpt.run.slotUnfilled', {
            defaultValue: 'No {{piece}} {{levels}} for {{name}}.',
            ...slotRule(slot, t),
            name,
          }),
    }))
  })
  return (
    <>
      {lines.map(({ key, text }, i) => (
        <Box key={key}>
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
