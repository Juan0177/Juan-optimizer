import { DropdownButton } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useTeamChar } from '@genshin-optimizer/gi/db-ui'
import { LoadoutName } from '@genshin-optimizer/gi/ui'
import PersonRoundedIcon from '@mui/icons-material/PersonRounded'
import { Box, Divider, MenuItem, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadoutDialog } from '../CharacterDisplay/LoadoutDialog'
import { useLoadouts } from '../CharacterDisplay/useLoadouts'
import { type } from '../TeamOptimize/ui'
import { ellipsisSx, fieldSx } from './field'

/** The loadout a member uses, and the character's others */
export function LoadoutPicker({
  teamId,
  teamCharId,
  characterKey,
}: {
  teamId: string
  teamCharId: string
  characterKey: CharacterKey
}) {
  const { t } = useTranslation('page_team')
  const { loadouts, switchTo, takeNew } = useLoadouts(teamId, teamCharId)
  const name = useTeamChar(teamCharId)?.name ?? ''
  const [open, setOpen] = useState(false)
  return (
    <>
      <DropdownButton
        fullWidth
        color="inherit"
        startIcon={<PersonRoundedIcon />}
        sx={fieldSx}
        title={
          <Box component="span" sx={ellipsisSx}>
            <LoadoutName name={name} characterKey={characterKey} />
          </Box>
        }
      >
        {loadouts.map(({ id, name, teams }) => (
          <MenuItem
            key={id}
            selected={id === teamCharId}
            onClick={() => switchTo(id)}
            sx={{ display: 'block', maxWidth: 360 }}
          >
            <Box sx={ellipsisSx}>
              <LoadoutName name={name} characterKey={characterKey} />
            </Box>
            <Typography noWrap sx={type.label}>
              {teams.join(' · ') || t('loadout.unused', 'Not used by a team')}
            </Typography>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={takeNew}>{t('loadout.new', 'New loadout')}</MenuItem>
        <MenuItem onClick={() => setOpen(true)}>
          {t('loadout.settings', 'Loadout settings…')}
        </MenuItem>
      </DropdownButton>
      {open && <LoadoutDialog onClose={() => setOpen(false)} />}
    </>
  )
}
