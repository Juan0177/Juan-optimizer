import { ascensionMaxLevel } from '@genshin-optimizer/gi/consts'
import { Box } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { LevelsChoice, LevelsOf } from './buildLevels'
import { numSx, Segmented } from './ui'

/** What one side has where the two differ: C2 · 9/9/10 */
function levelsText(t: TFunction, choice: LevelsChoice, side: LevelsOf) {
  const { level, ascension, constellation, talent } = choice[side]
  const { differs } = choice
  const cap =
    choice.build.level === choice.character.level
      ? `/${ascensionMaxLevel[ascension]}`
      : ''
  return [
    differs.level && `${t('teamOpt.result.levelShort', 'Lv.')} ${level}${cap}`,
    differs.constellation && `C${constellation}`,
    differs.talents && `${talent.auto}/${talent.skill}/${talent.burst}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A build's own levels beside its character's, the ones it is played at chosen */
export function LevelsPair({
  choice,
  label,
  names,
  hideNames = false,
  disabled,
  onChange,
}: {
  choice: LevelsChoice
  /** What it chooses for (the member's name) */
  label: string
  /** What each side is called */
  names: Record<LevelsOf, string>
  /** Only the levels are written (the names stand above) */
  hideNames?: boolean
  disabled?: boolean
  onChange: (at: LevelsOf) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Segmented
      size="small"
      aria-label={label}
      value={choice.at}
      onChange={onChange}
      options={(['build', 'character'] as const).map((side) => {
        const levels = levelsText(t, choice, side)
        return {
          value: side,
          disabled,
          ariaLabel: `${names[side]}: ${levels}`,
          label: (
            <Box component="span" sx={numSx}>
              {!hideNames && (
                <Box component="span" sx={{ mr: 0.625, opacity: 0.7 }}>
                  {names[side]}
                </Box>
              )}
              {levels}
            </Box>
          ),
        }
      })}
    />
  )
}
