import { SolidToggleButtonGroup } from '@genshin-optimizer/common/ui'
import { range } from '@genshin-optimizer/common/util'
import { maxConstellationCount } from '@genshin-optimizer/gi/consts'
import { CharacterContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import { getCharSheet } from '@genshin-optimizer/gi/sheets'
import { Box, ToggleButton, Typography } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { TalentDropdown } from './TalentDropdown'
import { TalentIcon } from './TalentIcon'

/** The open character's three talents, each with its level to choose */
export function TalentLevelRows({
  setTalent,
}: {
  setTalent: (talent: keyof ICharacter['talent'], level: number) => void
}) {
  const { t } = useTranslation(['page_character', 'sheet_gen'])
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const sheet = getCharSheet(characterKey, gender)
  return (['auto', 'skill', 'burst'] as const).map((key) => {
    const talent = sheet.getTalentOfKey(key)
    return (
      <Box key={key} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <TalentIcon src={talent?.img} size={40} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 600,
              lineHeight: 1.3,
              overflowWrap: 'anywhere',
            }}
          >
            {talent?.name}
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {t(`sheet_gen:talents.${key}`)}
          </Typography>
        </Box>
        <TalentDropdown
          talentKey={key}
          setTalent={(level) => setTalent(key, level)}
          title={(level) => `${t('card.level', 'Lv.')} ${level}`}
          dropDownButtonProps={{
            fullWidth: false,
            size: 'small',
            variant: 'outlined',
            sx: { flexShrink: 0, minWidth: 84, whiteSpace: 'nowrap' },
          }}
        />
      </Box>
    )
  })
}

/** C0 to C6, one of them on */
export function ConstellationToggle({
  value,
  onChange,
}: {
  value: number
  onChange: (constellation: number) => void
}) {
  const { t } = useTranslation(['page_character', 'sheet_gen'])
  return (
    <SolidToggleButtonGroup
      quiet
      exclusive
      fullWidth
      size="small"
      value={value}
      aria-label={t('constellations.setLevel')}
      onChange={(_, level: number | null) => level !== null && onChange(level)}
      sx={{
        flexWrap: 'nowrap',
        gap: 0.5,
        '& .MuiToggleButtonGroup-grouped': { px: 0.25, minWidth: 0 },
      }}
    >
      {range(0, maxConstellationCount).map((level) => (
        <ToggleButton
          key={level}
          value={level}
          aria-label={t('sheet_gen:constellationLvl', { level })}
        >
          C{level}
        </ToggleButton>
      ))}
    </SolidToggleButtonGroup>
  )
}
