import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded'
import { Divider, IconButton, Menu, MenuItem, Tooltip } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { useEquipBuilds } from '../TeamOptimize/EquipBuilds'
import { focusSx, tokens } from '../TeamOptimize/ui'
import type { MemberActions } from './useRoster'

/** What else a member's card can do: another character, its setup, its place, leaving the team */
export function MemberMenu({
  teamId,
  member,
  actions,
  onEdit,
  locked,
  size = 36,
}: {
  teamId: string
  member: TeamOptMember
  actions: MemberActions
  onEdit: () => void
  /** Why it can't be used now */
  locked?: string
  size?: number
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const only = useMemo(() => [member.characterKey], [member.characterKey])
  const equip = useEquipBuilds(teamId, only, true)
  const label = t('teamPage.memberMenu', 'Change, move or remove')
  const item = (action: (() => void) | undefined, text: ReactNode) =>
    action && (
      <MenuItem
        onClick={() => {
          setAnchor(null)
          action()
        }}
      >
        {text}
      </MenuItem>
    )
  return (
    <>
      <Tooltip arrow title={locked ?? label}>
        <span>
          <IconButton
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={!!anchor}
            disabled={!!locked}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{
              width: size,
              height: size,
              flexShrink: 0,
              borderRadius: tokens.radius.control,
              color: 'text.secondary',
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
              '&:hover': { color: 'text.primary', bgcolor: tokens.hover },
              ...focusSx,
            }}
          >
            <MoreHorizRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Menu
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {item(
          actions.onChangeCharacter,
          t('teamPage.changeCharacter', 'Change character…')
        )}
        {item(onEdit, t('member.edit', 'Edit levels and gear…'))}
        {!member.isTc && (
          <MenuItem
            component={RouterLink}
            to={`/teams/${teamId}/${member.characterKey}/upopt`}
            // (a tab opens where the last one was scrolled to: here far down the page)
            onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}
          >
            {t('member.improve', 'Improve artifacts')}
          </MenuItem>
        )}
        {item(
          equip.pending ? equip.open : undefined,
          t('teamPage.equipBuild', 'Equip this build…')
        )}
        {item(actions.onMoveBack, t('teamPage.moveBack', 'Move left'))}
        {item(actions.onMoveOn, t('teamPage.moveOn', 'Move right'))}
        <Divider />
        <MenuItem
          onClick={() => {
            setAnchor(null)
            actions.onRemove()
          }}
          sx={{ color: 'error.main' }}
        >
          {t('teamSettings.removeBtn')}
        </MenuItem>
      </Menu>
      {equip.dialog}
    </>
  )
}
