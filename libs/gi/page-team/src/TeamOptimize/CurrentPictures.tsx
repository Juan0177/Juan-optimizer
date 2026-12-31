import type {
  RunAttackState,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { runEnemyOf, Toast } from '@genshin-optimizer/gi/ui'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import { CircularProgress, IconButton, Menu, Tooltip } from '@mui/material'
import type { ComponentProps } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { expandStore } from './expandStore'
import { useFailureText } from './failureText'
import { defaultRotationTime } from './format'
import type { PictureKind } from './PictureMenu'
import { menuPaperSx, PictureMenuItems } from './PictureMenu'
import { useResultDetails } from './ResultDetails'
import { SheetPictureDialog } from './ResultSheet'
import { ResultPace } from './rotationLength'
import { TeamCardDialog } from './TeamCardButton'
import { focusSx } from './ui'
import { useTeamOptRefresh } from './useTeamOptRefresh'
import { useWrittenPace } from './useWrittenPace'
import { wornJob } from './wornBuilds'

/**
 * The pictures a result has, of the builds the team has now: they are worked out as one is asked
 * for, no run needed
 */
export function CurrentPictures({
  teamId,
  members,
  teamOpt,
  rotationTime,
  attackStates,
  disabled,
}: {
  teamId: string
  /** In the team's order */
  members: TeamOptMember[]
  teamOpt: TeamOpt
  rotationTime: number
  /** States every attack gets, as the figure beside it has them */
  attackStates?: readonly RunAttackState[]
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const failureText = useFailureText()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [asked, setAsked] = useState<{ kind: PictureKind; teamOpt: TeamOpt }>()
  const { state, run } = useTeamOptRefresh(database, asked)
  // biome-ignore lint/correctness/useExhaustiveDependencies: worked out once for each picture asked for
  useEffect(() => {
    if (asked)
      void run(
        wornJob(database, {
          teamId,
          gender,
          teamOpt: asked.teamOpt,
          attackStates,
        })
      )
  }, [asked])
  const close = () => setAsked(undefined)
  const isWorking = !!asked && !state?.result && !state?.error
  const label = t(
    'teamOpt.card.current',
    'A picture of the builds the team has now'
  )
  return (
    <>
      <Tooltip arrow title={label}>
        <span>
          <IconButton
            size="small"
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={!!anchor}
            aria-busy={isWorking}
            disabled={disabled}
            onClick={(e) => !isWorking && setAnchor(e.currentTarget)}
            sx={{ ...focusSx, width: 30, height: 30, color: 'text.secondary' }}
          >
            {isWorking ? (
              <CircularProgress size={16} color="inherit" />
            ) : (
              <ImageOutlinedIcon sx={{ fontSize: 18 }} />
            )}
          </IconButton>
        </span>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: menuPaperSx } }}
      >
        <PictureMenuItems
          cardHint={t(
            'teamOpt.card.statsHint',
            'A picture with each member’s stats'
          )}
          onPick={(kind) => {
            setAnchor(null)
            setAsked({ kind, teamOpt: { ...teamOpt, rotationTime } })
          }}
        />
      </Menu>
      {asked && state?.result && (
        <CurrentPicture
          kind={asked.kind}
          teamId={teamId}
          members={members}
          result={state.result}
          teamOpt={asked.teamOpt}
          onClose={close}
        />
      )}
      <Toast
        open={!!state?.error}
        onClose={close}
        tone="error"
        icon={<ErrorOutlineRoundedIcon />}
        message={state?.error && failureText(state.error)}
      />
    </>
  )
}

function CurrentPicture({
  kind,
  teamId,
  members,
  result,
  teamOpt,
  onClose,
}: Pick<
  ComponentProps<typeof SheetPictureDialog>,
  'teamId' | 'result' | 'onClose'
> & { kind: PictureKind; members: TeamOptMember[]; teamOpt: TeamOpt }) {
  const team = useTeam(teamId)
  const [enemy] = useState(() => team && runEnemyOf(team))
  const [open] = useState(() => expandStore(kind === 'sheet'))
  // (the sheet's Energy Recharge)
  const details = useResultDetails(teamId, teamOpt, result, open, 'worn')
  const rotationTime = teamOpt.rotationTime ?? defaultRotationTime
  const pace = useWrittenPace({
    teamId,
    members,
    seconds: rotationTime,
    enabled: true,
  })
  const shown = {
    teamId,
    result,
    runTeamOpt: teamOpt,
    rotationTime,
    enemy,
    onClose,
  }
  return (
    <ResultPace.Provider value={pace}>
      {kind === 'sheet' ? (
        <SheetPictureDialog {...shown} members={members} details={details} />
      ) : (
        <TeamCardDialog {...shown} />
      )}
    </ResultPace.Provider>
  )
}
