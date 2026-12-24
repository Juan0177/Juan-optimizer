import { DropdownButton, StarsDisplay } from '@genshin-optimizer/common/ui'
import type { ArtifactRarity } from '@genshin-optimizer/gi/consts'
import { MenuItem } from '@mui/material'
import { useTranslation } from 'react-i18next'

export function ArtifactRarityDropdown({
  rarity,
  onChange,
  filter,
  disabled = false,
}: {
  rarity?: ArtifactRarity
  onChange: (rarity: ArtifactRarity) => void
  /** The ones its set has */
  filter: (rarity: ArtifactRarity) => boolean
  disabled?: boolean
}) {
  const { t } = useTranslation('artifact')
  return (
    <DropdownButton
      variant="outlined"
      color="inherit"
      disabled={disabled}
      aria-label={t('editor.rarity')}
      title={
        rarity ? (
          <StarsDisplay stars={rarity} colored inline />
        ) : (
          t('editor.rarity')
        )
      }
      sx={{ flexShrink: 0 }}
    >
      {([5, 4, 3] as ArtifactRarity[]).filter(filter).map((option) => (
        <MenuItem
          key={option}
          selected={option === rarity}
          onClick={() => onChange(option)}
        >
          <StarsDisplay stars={option} colored inline />
        </MenuItem>
      ))}
    </DropdownButton>
  )
}
