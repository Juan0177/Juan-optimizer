import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { RenameField } from '@genshin-optimizer/gi/ui'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import CloseIcon from '@mui/icons-material/Close'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ElementType, ReactNode } from 'react'
import { Children, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFailureText } from './failureText'
import { formatRateFull } from './format'
import {
  searchedFor,
  undoFoundRotation,
  useVersionSearch,
  useVersionWork,
} from './kqmVersionQueue'
import { memberNamesOf } from './memberNames'
import { Clock } from './RotationSearchStatus'
import { shownLength } from './rotationLength'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import {
  focusSx,
  hairline,
  numSx,
  quickSx,
  rowHoverSx,
  tokens,
  type,
} from './ui'
import { useKqmProgress, useKqmRun, useKqmRunning } from './useKqmRun'
import { RotationLines, VersionFaces, VersionRoster } from './VersionFaces'
import type { VersionActions } from './VersionLineMenu'
import { VersionLineMenu } from './VersionLineMenu'
import {
  ProgressRing,
  SearchRing,
  useSearchPhaseText,
} from './VersionSearchStatus'
import type { VersionRow } from './versionRows'
import { versionTitle } from './versionRows'

/** Room for the row's buttons, so that the DPS lines up whichever of them it has */
const ACTIONS_WIDTH = 158

const Tag = ({ children }: { children: ReactNode }) => (
  <Box
    component="span"
    sx={{
      ...type.label,
      fontSize: 11,
      px: 0.75,
      py: '1px',
      borderRadius: tokens.radius.pill,
      border: hairline,
      flexShrink: 0,
    }}
  >
    {children}
  </Box>
)

/** What a team's row says and shows at its end: its search, its run, or its last result */
function useLineStatus(row: VersionRow) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { state } = useKqmRun(row.id)
  const isGoing = useKqmRunning(row.id)
  const { progress } = useKqmProgress(row.id)
  const { jobs } = useVersionWork()
  const search = useVersionSearch(row.id)
  const phaseText = useSearchPhaseText()
  const failureText = useFailureText()
  const at = jobs.findIndex((job) => job.id === row.id)
  const job = jobs[at]
  // (`state` ends a little after the run: its page shows the results first)
  const isRunning = state.type === 'running' && (isGoing || !row.fresh)
  const isWaiting = at > 0 && !job.tries && !isRunning
  const isWorking = !!search || isRunning || at === 0
  const seconds =
    row.summary?.rotationTime !== undefined
      ? t('teamOpt.versions.rotation', {
          defaultValue: '{{seconds}} s',
          seconds: shownLength(
            row.summary.rotationTime,
            row.summary.pace
          ).toFixed(1),
        })
      : undefined
  const percent = Math.round(progress * 100)
  const early = isRunning ? state.early : undefined
  const earlyDps =
    early && early.result.after.total / (early.runTeamOpt.rotationTime || 1)
  const failure =
    state.type === 'error' && !row.fresh ? failureText(state.failure) : ''
  const searched = searchedFor(database, row.id)
  const text = ((): ReactNode[] => {
    if (search)
      return [
        phaseText(search.phase),
        isRunning && `${percent}%`,
        search.phase === 'search' && search.began && (
          <Clock
            run={{ start: search.began, budget: search.seconds }}
            running
          />
        ),
      ]
    if (isRunning)
      return [
        t('teamOpt.versions.statusRunning', {
          defaultValue: 'Running {{percent}}%',
          percent,
        }),
      ]
    if (at === 0 && job.tries)
      return [t('teamOpt.versions.statusComparing', 'Comparing rotations')]
    if (isWaiting)
      return [
        job.search
          ? t('teamOpt.versions.statusSearchNext', 'Waiting for its search')
          : t('teamOpt.versions.statusQueued', 'Waiting'),
      ]
    if (failure) return [failure]
    if (!row.summary)
      return [
        row.hasRotation
          ? t('teamOpt.versions.statusNew', 'Not run')
          : t('teamOpt.versions.statusNoRotation', 'No rotation yet'),
      ]
    if (!row.fresh)
      return [t('teamOpt.versions.statusStale', 'Out of date'), seconds]
    return [
      seconds ?? t('teamOpt.versions.done', 'Up to date'),
      searched === 'found' &&
        t('teamOpt.versions.rotationFound', 'Rotation found'),
      searched === 'kept' &&
        t('teamOpt.versions.rotationKept', 'No better rotation found'),
    ]
  })().filter(Boolean)
  return {
    text,
    failure,
    isWaiting,
    isWorking,
    ring:
      search && !isRunning ? (
        <SearchRing search={search} />
      ) : (
        <ProgressRing
          value={progress >= 0.08 ? progress : undefined}
          size={18}
        />
      ),
    /** The best so far, while it works */
    soFar: Math.max(search?.dps ?? 0, earlyDps ?? 0) || undefined,
    wasFound: searched === 'found',
  }
}

/** A team of the family: its place, members, what is different, last run and DPS */
export function VersionLine({
  row,
  original,
  current,
  rootMembers,
  rootKqm,
  rank,
  maxDps,
  showRotation,
  selecting,
  selected,
  onToggleSelect,
  editing,
  onOpen,
  onRun,
  onSearch,
  onEditRotation,
  onLeaveQueue,
  ...menuActions
}: {
  row: VersionRow
  original: boolean
  /** Its page is the one shown */
  current: boolean
  rootMembers: CharacterKey[]
  rootKqm?: TeamOptKqm
  /** Its place by DPS; `maxDps`: the best one's (absent: nothing to rank) */
  rank?: number
  maxDps?: number
  showRotation: boolean
  selecting: boolean
  selected: boolean
  onToggleSelect: () => void
  /** Its rotation is open to edit under it */
  editing: boolean
  onOpen: () => void
  onRun: () => void
  /** Opens its rotation search, by the button pressed */
  onSearch: (anchor: HTMLElement) => void
  onEditRotation: () => void
  /** Its work is not to be done, or no further */
  onLeaveQueue: () => void
} & Pick<
  VersionActions,
  | 'onToggleTeams'
  | 'onEditVariant'
  | 'onDuplicate'
  | 'onMakeOriginal'
  | 'onDelete'
>) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const database = useDatabase()
  const theme = useTheme()
  const isNarrow = useMediaQuery(theme.breakpoints.down('md'))
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'))
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const [renaming, setRenaming] = useState(false)
  const status = useLineStatus(row)
  const { isWaiting, isWorking } = status
  const isIdle = !isWaiting && !isWorking

  const { autoName, number, changes, ...title } = useMemo(
    () => versionTitle(row, rootMembers, { i18n, gender }),
    [row, rootMembers, i18n, gender]
  )
  const isAutoNamed = !original && title.isAutoNamed
  const rotation = useMemo(() => {
    if (!showRotation) return undefined
    const { text, opener } = writtenRotationOf(database, kqmRotationId(row.id))
    if (!text.trim()) return undefined
    return {
      text,
      opener,
      names: memberNamesOf(
        row.members.map((characterKey) => ({ characterKey })),
        i18n,
        gender
      ),
    }
  }, [showRotation, database, row, i18n, gender])
  const dps =
    row.value !== undefined
      ? formatRateFull(row.value, undefined, i18n?.language)
      : undefined
  const isBest = rank === 1 && row.fresh
  // (a field can't be in a button)
  const RowBody: ElementType = renaming ? Box : ButtonBase
  const findLabel = t(
    'page_team:teamOpt.versions.findRotation',
    'Find its best rotation'
  )
  const editLabel = t(
    'page_team:teamOpt.versions.editRotation',
    'Edit its rotation'
  )

  return (
    <Box
      sx={(theme) => ({
        position: 'relative',
        '& + &': { borderTop: hairline },
        ...(selecting && selected
          ? { bgcolor: alpha(theme.palette.primary.main, 0.09) }
          : current
            ? {
                bgcolor: alpha(theme.palette.primary.main, 0.065),
                boxShadow: `inset 3px 0 0 ${giTokens.gold}`,
              }
            : rowHoverSx),
      })}
    >
      <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        {selecting && (
          <Checkbox
            size="small"
            checked={selected}
            onChange={onToggleSelect}
            inputProps={{
              'aria-label': t('page_team:teamOpt.versions.selectRow', {
                defaultValue: 'Select {{name}}',
                name: row.name,
              }),
            }}
            sx={{ ml: { xs: 0.75, sm: 1.25 }, p: 0.5, flexShrink: 0 }}
          />
        )}
        <RowBody
          {...(!renaming && {
            onClick: selecting ? onToggleSelect : current ? undefined : onOpen,
            disabled: !selecting && current,
            'aria-label': [row.name, dps].filter(Boolean).join(', '),
          })}
          sx={{
            ...focusSx,
            flex: 1,
            minWidth: 0,
            display: { xs: 'grid', sm: 'flex' },
            gridTemplateColumns: 'auto auto minmax(0, 1fr)',
            gridTemplateAreas: '"rank faces value" ". text text"',
            columnGap: { xs: 1, sm: 1.75 },
            rowGap: 0.75,
            alignItems: 'center',
            justifyContent: 'flex-start',
            textAlign: 'left',
            pl: selecting ? 0.5 : { xs: 1, sm: 2 },
            pr: { xs: 1.5, sm: selecting ? 2 : 1 },
            py: { xs: 1.25, sm: 1.35 },
            borderRadius: 0,
          }}
        >
          {maxDps !== undefined && (
            <Typography
              component="span"
              sx={{
                gridArea: 'rank',
                width: { xs: 18, sm: 22 },
                textAlign: 'right',
                flexShrink: 0,
                ...numSx,
                fontSize: rank === 1 ? 14 : 13,
                fontWeight: rank === 1 ? 750 : 550,
                color: isBest ? giTokens.goldLight : 'text.disabled',
              }}
            >
              {rank ?? '–'}
            </Typography>
          )}
          <Box
            sx={{
              gridArea: 'faces',
              display: 'flex',
              gap: { xs: 0.625, sm: 0.75 },
              flexShrink: 0,
            }}
          >
            <VersionFaces
              row={row}
              rootMembers={original ? undefined : rootMembers}
              rootKqm={rootKqm}
              size={isPhone ? 38 : 44}
            />
          </Box>
          <Box
            sx={{
              gridArea: 'text',
              flex: 1,
              minWidth: 0,
              // (its buttons are beside it)
              pr: { xs: selecting ? 0 : 13, sm: 0 },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.875,
                minWidth: 0,
              }}
            >
              {renaming ? (
                <RenameField
                  name={row.name}
                  label={t('page_team:team.name')}
                  placeholder={original ? undefined : autoName}
                  onDone={(typed, byKey) => {
                    // (a variant without a name goes by its members)
                    const name = typed || (original ? '' : autoName)
                    if (typed !== undefined && name)
                      database.teams.set(row.id, { name })
                    setRenaming(false)
                    if (byKey) more.current?.focus()
                  }}
                  sx={{
                    // (its text where the name was, in a row as high)
                    m: '-5px 0 -5px -9px',
                    fontSize: { xs: 16, sm: 14.5 },
                    fontWeight: 650,
                  }}
                />
              ) : (
                <Typography
                  title={row.name}
                  sx={{
                    fontSize: 14.5,
                    fontWeight: 650,
                    lineHeight: 1.35,
                    minWidth: 0,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitBoxOrient: 'vertical',
                    WebkitLineClamp: { xs: 2, md: 1 },
                    overflowWrap: 'anywhere',
                  }}
                >
                  {!isAutoNamed ? (
                    row.name
                  ) : isNarrow && changes.length ? (
                    changes.join(' · ')
                  ) : (
                    <VersionRoster row={row} rootMembers={rootMembers} />
                  )}
                  {isAutoNamed && number && (
                    <Box
                      component="span"
                      sx={{ color: 'text.secondary', fontWeight: 500 }}
                    >
                      {number}
                    </Box>
                  )}
                </Typography>
              )}
              {original && (
                <Tag>
                  {t('page_team:teamOpt.versions.original', 'Original')}
                </Tag>
              )}
              {/* juanlab: a variant whose teammates keep the original's gear */}
              {!original && row.keeps && (
                <Tag>
                  {t(
                    'page_team:teamOpt.versions.keptTag',
                    "Teammates' gear kept"
                  )}
                </Tag>
              )}
              {!original && row.showInTeams && (
                <Tooltip
                  arrow
                  title={t(
                    'page_team:teamOpt.versions.inTeamsTip',
                    'Shown on the main Teams tab'
                  )}
                >
                  <Box component="span" sx={{ display: 'inline-flex' }}>
                    <Tag>
                      {t('page_team:teamOpt.versions.inTeams', 'In Teams')}
                    </Tag>
                  </Box>
                </Tooltip>
              )}
            </Box>
            <Typography
              noWrap={!status.failure}
              title={status.failure || undefined}
              sx={{
                ...type.label,
                ...numSx,
                mt: 0.25,
                ...(status.failure && {
                  color: 'warning.main',
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 2,
                }),
              }}
            >
              {Children.toArray([
                ...status.text,
                // (one with a name of its own: what is different in it)
                ...(!original && !isAutoNamed && isIdle && !status.failure
                  ? changes
                  : []),
              ]).flatMap((part, i) => (i > 0 ? [' · ', part] : [part]))}
            </Typography>
          </Box>
          <Box
            sx={{
              gridArea: 'value',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 0.875,
              flexShrink: 0,
              minWidth: { xs: 0, sm: 92 },
            }}
          >
            {isWorking ? (
              <>
                {!!status.soFar && (
                  <Typography
                    sx={{
                      fontSize: 15,
                      fontWeight: 600,
                      ...numSx,
                      color: 'text.secondary',
                    }}
                  >
                    {formatRateFull(status.soFar, undefined, i18n?.language)}
                  </Typography>
                )}
                {status.ring}
              </>
            ) : (
              <Typography
                sx={{
                  fontSize: 16,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  ...numSx,
                  fontWeight: 700,
                  color: isBest
                    ? giTokens.goldLight
                    : row.fresh
                      ? 'text.primary'
                      : 'text.disabled',
                }}
              >
                {dps ?? '–'}
              </Typography>
            )}
          </Box>
        </RowBody>

        {!selecting && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 0.25,
              pr: 1,
              flexShrink: 0,
              width: { sm: ACTIONS_WIDTH },
              position: { xs: 'absolute', sm: 'static' },
              right: 0,
              bottom: 8,
              '& .MuiIconButton-root': {
                color: 'text.secondary',
                ...quickSx,
                '&:hover': { color: 'text.primary' },
              },
            }}
          >
            {isIdle && !row.fresh && (
              <Button
                size="small"
                onClick={(e) =>
                  row.hasRotation ? onRun() : onSearch(e.currentTarget)
                }
                sx={{ minWidth: 0, px: 1, whiteSpace: 'nowrap' }}
              >
                {row.hasRotation
                  ? t('page_team:teamOpt.versions.run', 'Run')
                  : t('page_team:teamOpt.versions.findOne', 'Find rotation')}
              </Button>
            )}
            {!isIdle && (
              <Tooltip
                title={
                  isWaiting
                    ? t(
                        'page_team:teamOpt.versions.leaveQueue',
                        'Don’t run this one'
                      )
                    : t(
                        'page_team:teamOpt.versions.stopOne',
                        'Stop this one, go on with the others'
                      )
                }
              >
                <IconButton
                  size="small"
                  onClick={onLeaveQueue}
                  aria-label={
                    isWaiting
                      ? t(
                          'page_team:teamOpt.versions.leaveQueue',
                          'Don’t run this one'
                        )
                      : t('page_team:teamOpt.versions.stop', 'Stop')
                  }
                >
                  <CloseIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {!isPhone && isIdle && row.hasRotation && (
              <Tooltip title={findLabel}>
                <IconButton
                  size="small"
                  onClick={(e) => onSearch(e.currentTarget)}
                  aria-label={findLabel}
                  aria-haspopup="dialog"
                >
                  <AutoFixHighIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </Tooltip>
            )}
            {!isPhone && (
              <Tooltip title={editLabel}>
                <IconButton
                  size="small"
                  onClick={onEditRotation}
                  aria-label={editLabel}
                  aria-expanded={editing}
                  sx={
                    editing ? { color: 'primary.main !important' } : undefined
                  }
                >
                  <EditOutlinedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </Tooltip>
            )}
            <IconButton
              ref={more}
              size="small"
              onClick={(e) => setMenu(e.currentTarget)}
              aria-label={t('page_team:teamOpt.versions.more', 'More')}
              aria-haspopup="menu"
            >
              <MoreVertRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>
        )}
      </Box>

      {rotation && !editing && (
        <Box
          sx={{
            pl: { xs: 1.25, sm: maxDps !== undefined ? 6.5 : 2 },
            pr: { xs: 1.25, sm: 2 },
            pb: 1.5,
          }}
        >
          <Box
            sx={{
              px: 1.25,
              py: 0.875,
              borderRadius: tokens.radius.control,
              bgcolor: alpha(giTokens.parchment, 0.028),
              border: hairline,
            }}
          >
            <RotationLines {...rotation} />
          </Box>
        </Box>
      )}

      {/* its DPS beside the best one's */}
      {row.value !== undefined && !!maxDps && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            height: 2,
            pointerEvents: 'none',
            width: `${Math.max(0, Math.min(1, row.value / maxDps)) * 100}%`,
            bgcolor: isBest
              ? alpha(giTokens.gold, 0.5)
              : alpha(giTokens.parchment, row.fresh ? 0.1 : 0.045),
          }}
        />
      )}

      <VersionLineMenu
        anchor={menu}
        onClose={() => setMenu(null)}
        isEditing={editing}
        isInTeams={row.showInTeams}
        actions={{
          ...menuActions,
          onRename: () => setRenaming(true),
          onRunAgain: isIdle && row.fresh ? onRun : undefined,
          onSearch:
            isPhone && isIdle
              ? () => more.current && onSearch(more.current)
              : undefined,
          onEditRotation: isPhone ? onEditRotation : undefined,
          onUndoFound:
            isIdle && status.wasFound
              ? () => undoFoundRotation(database, row.id)
              : undefined,
        }}
      />
    </Box>
  )
}
