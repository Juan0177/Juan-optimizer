import { useBoolState } from '@genshin-optimizer/common/react-util'
import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import BorderColorIcon from '@mui/icons-material/BorderColor'
import PersonIcon from '@mui/icons-material/Person'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import type { Theme } from '@mui/material'
import { Box, Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildPill } from '../BuildSwitcher'
import { ellipsisSx, fieldButtonSx } from '../fieldButtonSx'
import { EquipMemberBuildButton } from '../TeamOptimize/EquipBuilds'
import { openBuildStudio } from './BuildStudio'
import { LoadoutEditorModal } from './LoadoutEditorModal'

/**
 * The open member's build (the switcher, the studio for every build, and Equip while a saved build
 * is not worn) and, quieter, its loadout: the buffs and optimizer settings it uses.
 */
export function LoadoutHeader() {
  const { teamId, teamChar, teamCharId } = useContext(TeamCharacterContext)
  const { t } = useTranslation('page_team')
  const [showLoadout, onShowLoadout, onCloseLoadout] = useBoolState()

  return (
    <Box sx={{ display: 'flex', gap: 1, minWidth: 0, alignItems: 'center' }}>
      <BuildPill
        teamId={teamId}
        teamCharId={teamCharId}
        sx={{ flex: { xs: '1 1 0', md: '0 1 auto' }, maxWidth: { md: 320 } }}
        footer={(close) => (
          <Button
            size="small"
            color="inherit"
            startIcon={<ViewModuleRoundedIcon />}
            onClick={() => {
              close()
              openBuildStudio(teamId, teamCharId)
            }}
          >
            {t('buildSwitch.manage', 'All builds…')}
          </Button>
        )}
      />
      <EquipMemberBuildButton teamId={teamId} characterKey={teamChar.key} />
      <BootstrapTooltip
        placement="top"
        title={
          <TooltipTitle
            title={t('loadout.edit')}
            description={teamChar.description}
          />
        }
      >
        <Button
          startIcon={<PersonIcon />}
          endIcon={<BorderColorIcon />}
          sx={chooserSx}
          onClick={onShowLoadout}
        >
          <Box component="span" sx={ellipsisSx}>
            {teamChar.name}
          </Box>
        </Button>
      </BootstrapTooltip>
      <LoadoutEditorModal open={showLoadout} onClose={onCloseLoadout} />
    </Box>
  )
}

function TooltipTitle({
  title,
  description,
}: {
  title: ReactNode
  description?: string
}) {
  return (
    <Box>
      <Box sx={{ display: 'flex', color: 'primary.light', gap: 1 }}>
        <BorderColorIcon fontSize="small" />
        <Typography>
          <strong>{title}</strong>
        </Typography>
      </Box>
      {!!description && <Typography>{description}</Typography>}
    </Box>
  )
}

/** Side by side and sharing the row on small screens; natural width (capped) next to the tabs. */
function chooserSx(theme: Theme) {
  return {
    ...fieldButtonSx(theme),
    flex: { xs: '1 1 0', md: '0 1 auto' },
    maxWidth: { md: 320 },
  }
}
