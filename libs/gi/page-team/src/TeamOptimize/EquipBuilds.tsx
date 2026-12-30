import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import type { ButtonProps } from '@mui/material'
import { Button, Tooltip, useMediaQuery, useTheme } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { equipChanges, teamBuildsEquip, undoTeamEquip } from './apply'
import { EquipDiffDialog } from './EquipDiffDialog'

/**
 * The team's saved builds as an Equip puts them on (`teamBuildsEquip`), and the members whose
 * build is not what their character wears yet (`only`: of these members)
 */
function useBuildsToEquip(teamId: string, only?: readonly CharacterKey[]) {
  const database = useDatabase()
  const team = useTeam(teamId)
  const arts = useDataManagerValues(database.arts)
  const weapons = useDataManagerValues(database.weapons)
  const builds = useDataManagerValues(database.builds)
  return useMemo(() => {
    const source = teamBuildsEquip(database, teamId)
    const members = equipChanges(database, teamId, source, {
      keepLoadouts: true,
    })
      .map((m) => m.characterKey)
      .filter((key) => !only || only.includes(key))
    return { source, members }
    // (the gear moves, a build changes, or the team picks another build)
  }, [database, teamId, only, team, arts, weapons, builds])
}

/**
 * Equip for saved builds: the dialog (what each member gets, and the gear it takes from others),
 * then a toast that undoes it. `only`: of these members (absent: the team's); `single`: one
 * member's build, from its own page.
 */
export function useEquipBuilds(
  teamId: string,
  only?: readonly CharacterKey[],
  single = false
): { pending: number; open: () => void; dialog: ReactNode } {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { source, members } = useBuildsToEquip(teamId, only)
  const [open, setOpen] = useState(false)
  return {
    pending: members.length,
    open: () => setOpen(true),
    dialog: open && (
      <EquipDiffDialog
        teamId={teamId}
        result={source}
        builds
        only={only}
        single={single}
        open
        onClose={() => setOpen(false)}
        onEquipped={(count) =>
          showUndoToast({
            message: t('equipBuilds.done', {
              defaultValue_one: 'Equipped {{count}} build',
              defaultValue_other: 'Equipped {{count}} builds',
              count,
            }),
            undo: () => undoTeamEquip(database, teamId, { partial: true }),
          })
        }
      />
    ),
  }
}

/**
 * "Equip builds": every member's saved build on its character at once, shown while one is not
 * worn yet (`only`: of these members; `locked`: why it can't be used now)
 */
export function EquipTeamBuildsButton({
  teamId,
  only,
  locked,
  ...props
}: {
  teamId: string
  only?: readonly CharacterKey[]
  locked?: string
} & Omit<ButtonProps, 'onClick'>) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  const compact = !useMediaQuery(theme.breakpoints.up('sm'))
  const { pending, open, dialog } = useEquipBuilds(teamId, only)
  if (!pending) return null
  const label = t('equipBuilds.button', 'Equip builds')
  return (
    <>
      <Tooltip
        arrow
        describeChild
        title={
          locked ??
          t('equipBuilds.tip', {
            defaultValue_one:
              'Put each member’s saved build on its character: {{count}} is not worn yet. You see what moves first.',
            defaultValue_other:
              'Put each member’s saved build on its character: {{count}} are not worn yet. You see what moves first.',
            count: pending,
          })
        }
      >
        <span>
          <Button
            size="small"
            color="inherit"
            startIcon={compact ? undefined : <CheckroomIcon />}
            aria-label={compact ? label : undefined}
            disabled={!!locked}
            onClick={open}
            {...props}
            sx={[
              { whiteSpace: 'nowrap' },
              compact && { minWidth: 0, px: 1 },
              ...(Array.isArray(props.sx) ? props.sx : [props.sx]),
            ]}
          >
            {compact ? <CheckroomIcon fontSize="small" /> : label}
          </Button>
        </span>
      </Tooltip>
      {dialog}
    </>
  )
}

/** "Equip": a member's saved build on its character, shown while it is not worn yet */
export function EquipMemberBuildButton({
  teamId,
  characterKey,
}: {
  teamId: string
  characterKey: CharacterKey
}) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  const compact = !useMediaQuery(theme.breakpoints.up('md'))
  const only = useMemo(() => [characterKey], [characterKey])
  const { pending, open, dialog } = useEquipBuilds(teamId, only, true)
  if (!pending) return null
  const label = t('equipBuilds.member', 'Equip')
  return (
    <>
      <Tooltip
        arrow
        describeChild
        title={t(
          'equipBuilds.memberTip',
          'Put this saved build’s artifacts and weapon on the character, taken from whoever wears them. You see what moves first.'
        )}
      >
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={compact ? undefined : <CheckroomIcon />}
          aria-label={compact ? label : undefined}
          onClick={open}
          sx={{
            flexShrink: 0,
            whiteSpace: 'nowrap',
            ...(compact && { minWidth: 0, px: 1 }),
          }}
        >
          {compact ? <CheckroomIcon fontSize="small" /> : label}
        </Button>
      </Tooltip>
      {dialog}
    </>
  )
}
