import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { Fold } from '@genshin-optimizer/common/ui'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { removeTeamWithUndo, showUndoToast } from '@genshin-optimizer/gi/ui'
import AddIcon from '@mui/icons-material/Add'
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded'
import CloseIcon from '@mui/icons-material/Close'
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded'
import {
  alpha,
  Box,
  Button,
  CircularProgress,
  Drawer,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import type { VersionJob } from './kqmVersionQueue'
import {
  dropVersionJobs,
  queueVersionJobs,
  stopVersionJobs,
  useVersionWork,
} from './kqmVersionQueue'
import {
  createVersion,
  editVersion,
  makeOriginal,
  setShowInTeams,
  versionRoot,
  versionsOf,
} from './kqmVersions'
import { NewVersionDialog } from './NewVersionDialog'
import { VersionRotationEditor } from './RotationFields'
import { useListMotion } from './RotationSearchRows'
import { focusSx, hairline, insetSx, numSx, quickSx, tokens, type } from './ui'
import {
  useVersionFilters,
  useVersionRanks,
  useVersionRows,
} from './useVersionList'
import { VersionCombosDialog } from './VersionCombosDialog'
import { VersionLine } from './VersionLine'
import { VersionSearchPopover } from './VersionSearchPopover'
import { VersionsFilters } from './VersionsFilters'
import { SelectionBar, VersionsFooter } from './VersionsFooter'
import { VersionsShare } from './VersionsShare'
import { savedSearchSeconds } from './versionSearchTime'
import { setPanelFor, usePanelFor } from './versionsPanel'

/** The variants to delete once the team shown, one of them, is left: by the next page's panel */
let removeOnLeaving: string[] | undefined

/** The KQM entry point and result shortcut both open the team's variants drawer. */
export function VersionsButton({
  teamId,
  compare = false,
}: {
  teamId: string
  compare?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  useDataManagerValues(database.teams)
  const { jobs } = useVersionWork()
  const rootId = versionRoot(database, teamId)
  const versionIds = versionsOf(database, rootId)
  const count = versionIds.length
  const running = jobs.some(
    ({ id }) => id === rootId || versionIds.includes(id)
  )
  const open = usePanelFor() === rootId
  const label = compare
    ? t('teamOpt.versions.compareVariants', 'Compare variants')
    : count
      ? t('teamOpt.versions.teamVariantsCount', {
          defaultValue: 'Team variants ({{count}})',
          count,
        })
      : t('teamOpt.versions.teamVariants', 'Team variants')
  return (
    <Button
      variant="outlined"
      color="inherit"
      startIcon={<CallSplitRoundedIcon sx={{ fontSize: '19px !important' }} />}
      onClick={() => setPanelFor(rootId)}
      aria-haspopup="dialog"
      aria-expanded={open}
      sx={{
        ...quickSx,
        ...focusSx,
        minHeight: 36,
        borderColor: tokens.hairlineStrong,
      }}
    >
      {label}
      {running && (
        <CircularProgress aria-hidden size={14} thickness={5} sx={{ ml: 1 }} />
      )}
    </Button>
  )
}

/** Deletes variants, with Undo: their searches and runs are not done either */
function useRemoveVersions() {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  return (ids: readonly string[]) => {
    const [first, ...rest] = ids.filter((id) => database.teams.get(id))
    if (!first) return
    dropVersionJobs(ids)
    const name = database.teams.get(first)?.name ?? ''
    const undo = removeTeamWithUndo(database, first, { versionIds: rest })
    showUndoToast({
      message: rest.length
        ? t('teamOpt.versions.deletedMany', {
            defaultValue: 'Deleted {{count}} variants',
            count: rest.length + 1,
          })
        : t('teamOpt.versions.deletedOne', {
            defaultValue: 'Deleted “{{name}}”',
            name,
          }),
      undo,
    })
  }
}

/** The panel of a team's variants, once on the KQM tab (`VersionsButton` opens it) */
export function VersionsDrawer({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  useDataManagerValues(database.teams)
  const rootId = versionRoot(database, teamId)
  const open = usePanelFor() === rootId
  const close = () => setPanelFor(undefined)
  const remove = useRef(useRemoveVersions())
  useEffect(() => {
    const ids = removeOnLeaving
    if (!ids || ids.includes(teamId)) return
    removeOnLeaving = undefined
    remove.current(ids)
  }, [teamId])
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={close}
      transitionDuration={{ enter: 220, exit: 180 }}
      PaperProps={{
        role: 'dialog',
        'aria-modal': true,
        'aria-label': t('teamOpt.versions.teamVariants', 'Team variants'),
        sx: {
          width: { xs: '100%', md: 840, lg: 940 },
          maxWidth: '100%',
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          borderLeft: hairline,
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      <KqmVersions teamId={teamId} onLeave={close} onClose={close} />
    </Drawer>
  )
}

/** The panel's title and its main actions; on a phone the actions are under it */
function Header({
  count,
  onNew,
  onCombine,
  onClose,
  share,
}: {
  count: number
  onNew: () => void
  onCombine?: () => void
  onClose?: () => void
  share: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const buttonSx = {
    minHeight: { xs: 40, sm: 34 },
    px: { xs: 1.25, sm: 1.5 },
    flex: { xs: '1 1 auto', sm: 'none' },
    whiteSpace: 'nowrap',
    fontWeight: 600,
    '& .MuiButton-startIcon': { display: { xs: 'none', sm: 'flex' } },
  } as const
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateAreas: {
          xs: '"title close" "actions actions"',
          sm: '"title actions close"',
        },
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr) auto',
          sm: 'minmax(0, 1fr) auto auto',
        },
        alignItems: 'center',
        columnGap: 1,
        rowGap: 0.5,
        pl: { xs: 1.5, sm: 3 },
        pr: { xs: 1.5, sm: 2 },
        pt: { xs: 0.5, sm: 1.25 },
        pb: 1.25,
        minHeight: 60,
        borderBottom: hairline,
        flexShrink: 0,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          gridArea: 'title',
          minWidth: 0,
        }}
      >
        <Typography component="h2" sx={{ ...type.section, fontSize: 18 }}>
          {t('teamOpt.versions.teamVariants', 'Team variants')}
        </Typography>
        {count > 0 && (
          <Box
            component="span"
            sx={{
              ...type.label,
              ...numSx,
              fontSize: 12,
              px: 0.9,
              py: '1px',
              borderRadius: tokens.radius.pill,
              bgcolor: alpha(giTokens.parchment, 0.08),
            }}
          >
            {count}
          </Box>
        )}
      </Box>
      <Box
        sx={{
          gridArea: 'actions',
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.75, sm: 1 },
        }}
      >
        <Button
          size="small"
          variant={count ? 'outlined' : 'contained'}
          color={count ? 'inherit' : undefined}
          startIcon={<AddIcon />}
          onClick={onNew}
          sx={{
            ...buttonSx,
            ...(count ? { borderColor: tokens.hairlineStrong } : giCtaSx),
          }}
        >
          {t('teamOpt.versions.newVariant', 'New variant')}
        </Button>
        {onCombine && (
          <Tooltip
            arrow
            describeChild
            title={t(
              'teamOpt.versions.combosButtonTip',
              'Several at once: teams from up to 8 characters, constellations and signature weapons side by side'
            )}
          >
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={
                <GridViewRoundedIcon sx={{ fontSize: '17px !important' }} />
              }
              onClick={onCombine}
              sx={{ ...buttonSx, borderColor: tokens.hairlineStrong }}
            >
              {t('teamOpt.versions.combosTitle', 'Combinations')}
            </Button>
          </Tooltip>
        )}
        {share}
      </Box>
      {onClose && (
        <IconButton
          onClick={onClose}
          aria-label={t('teamOpt.editor.close', 'Close')}
          sx={{
            ...quickSx,
            ...focusSx,
            gridArea: 'close',
            width: { xs: 44, sm: 40 },
            height: { xs: 44, sm: 40 },
            mr: { xs: -1, sm: 0 },
          }}
        >
          <CloseIcon />
        </IconButton>
      )}
    </Box>
  )
}

/**
 * The team's variants (KQM): teams of their own with members swapped, under the original's KQM
 * settings, side by side with it. Their rotations are found and their builds run one after another,
 * in the background; each row opens its team.
 */
export function KqmVersions({
  teamId,
  onLeave,
  onClose,
}: {
  teamId: string
  /** Another team's page is opened from it */
  onLeave?: () => void
  onClose?: () => void
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const database = useDatabase()
  const navigate = useNavigate()
  const { jobs } = useVersionWork()
  const remove = useRemoveVersions()
  // the New variant window, as a copy of a team of the family (Duplicate) or one's own (Edit)
  const [creating, setCreating] = useState<{ from?: string; edit?: string }>()
  const [combining, setCombining] = useState(false)
  /** The teams to look for rotations for, by the button pressed */
  const [searching, setSearching] = useState<{
    anchor: HTMLElement
    ids: string[]
    originalId?: string
  }>()
  /** The team whose rotation is open to edit here */
  const [editing, setEditing] = useState<string>()
  const [showRotations, setShowRotations] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<string>>()

  const rootId = versionRoot(database, teamId)
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const { root, versions, all } = useVersionRows(rootId)
  const { rankOf, maxDps } = useVersionRanks(all)
  const filters = useVersionFilters(all)
  const { shown } = filters
  const list = useRef<HTMLDivElement>(null)
  useListMotion(list, shown.map((r) => r.id).join())

  const site = { database, gender, i18n }
  const queue = (next: readonly VersionJob[]) => queueVersionJobs(site, next)
  /** Their builds, or (none written) their rotation first */
  const run = (ids: readonly string[]) =>
    queue(
      ids.map((id) =>
        all.find((r) => r.id === id)?.hasRotation === false
          ? { id, search: { seconds: savedSearchSeconds() } }
          : { id }
      )
    )
  /** Changed by hand: what it had under way or waited for was for it as it was */
  const redo = (id: string) => {
    const search = jobs.find((job) => job.id === id)?.search
    dropVersionJobs([id])
    if (search) queue([{ id, search }])
    else run([id])
  }
  const hasVersions = versions.length > 0
  const isSelecting = !!ticked && hasVersions
  const selected = all.filter((r) => ticked?.has(r.id)).map((r) => r.id)
  const deletable = selected.filter((id) => id !== rootId)
  const allTicked = shown.length > 0 && shown.every((r) => ticked?.has(r.id))
  const tick = (ids: readonly string[], isOn: boolean) =>
    setTicked((now) => {
      const next = new Set(now)
      for (const id of ids) {
        if (isOn) next.add(id)
        else next.delete(id)
      }
      return next
    })
  const removeAll = (ids: readonly string[]) => {
    setTicked(undefined)
    if (!ids.includes(teamId)) return remove(ids)
    removeOnLeaving = [...ids]
    dropVersionJobs(ids)
    navigate(`/teams/${rootId}/kqm`)
  }

  return (
    <Box
      sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
    >
      <Header
        count={versions.length}
        onNew={() => setCreating({})}
        onCombine={root.members.length ? () => setCombining(true) : undefined}
        onClose={onClose}
        share={hasVersions && <VersionsShare rows={all} rootId={rootId} />}
      />
      {hasVersions && (
        <VersionsFilters
          query={filters.query}
          onQuery={filters.setQuery}
          sort={filters.sort}
          onSort={filters.setSort}
          showRotations={showRotations}
          onShowRotations={() => setShowRotations((now) => !now)}
          selecting={isSelecting}
          onSelecting={() => {
            setEditing(undefined)
            setTicked(isSelecting ? undefined : new Set())
          }}
          characters={filters.characters}
          picked={filters.picked}
          onPick={filters.togglePick}
          onClear={filters.clear}
        />
      )}

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          px: { xs: 1.5, sm: 3 },
          py: { xs: 1.5, sm: 2 },
        }}
      >
        {filters.isNarrowed && shown.length > 0 && (
          <Typography sx={{ ...type.label, ...numSx, fontSize: 12, mb: 1 }}>
            {t('page_team:teamOpt.versions.showingCount', {
              defaultValue: 'Showing {{shown}} of {{total}}',
              shown: shown.length,
              total: all.length,
            })}
          </Typography>
        )}
        <Box
          ref={list}
          sx={{
            ...insetSx,
            position: 'relative',
            overflow: 'hidden',
            '& > * + *': { borderTop: hairline },
          }}
        >
          {shown.length === 0 && (
            <Box sx={{ px: 2, py: 4, textAlign: 'center' }}>
              <Typography sx={type.label}>
                {t(
                  'page_team:teamOpt.versions.noMatchingVariants',
                  'No variants match the current filter.'
                )}
              </Typography>
              <Button size="small" color="inherit" onClick={filters.clear}>
                {t('page_team:teamOpt.versions.clearFilters', 'Clear')}
              </Button>
            </Box>
          )}
          {shown.map((row) => {
            const isOriginal = row.id === rootId
            return (
              <Box key={row.id} data-key={row.id}>
                <VersionLine
                  row={row}
                  original={isOriginal}
                  current={row.id === teamId}
                  rootMembers={root.members}
                  rootKqm={rootKqm}
                  rank={hasVersions ? rankOf.get(row.id) : undefined}
                  maxDps={hasVersions ? maxDps : undefined}
                  showRotation={showRotations}
                  selecting={isSelecting}
                  selected={!!ticked?.has(row.id)}
                  onToggleSelect={() => tick([row.id], !ticked?.has(row.id))}
                  editing={editing === row.id}
                  onOpen={() => {
                    onLeave?.()
                    navigate(`/teams/${row.id}/kqm`)
                  }}
                  onRun={() => run([row.id])}
                  onSearch={(anchor) => setSearching({ anchor, ids: [row.id] })}
                  onEditRotation={() =>
                    setEditing((now) => (now === row.id ? undefined : row.id))
                  }
                  onLeaveQueue={() => stopVersionJobs([row.id])}
                  onDuplicate={() => setCreating({ from: row.id })}
                  {...(!isOriginal && {
                    onEditVariant: () => setCreating({ edit: row.id }),
                    onToggleTeams: () =>
                      setShowInTeams(database, row.id, !row.showInTeams),
                    onMakeOriginal: () => {
                      if (makeOriginal(database, row.id, { i18n, gender }))
                        setPanelFor(row.id)
                    },
                    onDelete: () => removeAll([row.id]),
                  })}
                />
                <Fold in={editing === row.id} unmountOnExit>
                  <VersionRotationEditor
                    teamId={row.id}
                    onClose={() => setEditing(undefined)}
                    onSaved={() => {
                      setEditing(undefined)
                      dropVersionJobs([row.id])
                      queue([{ id: row.id }])
                    }}
                  />
                </Fold>
              </Box>
            )
          })}
          {!hasVersions && (
            <Typography sx={{ ...type.label, px: 2, py: 1.75 }}>
              {t(
                'page_team:teamOpt.versions.noVariants',
                'Create a variant to compare lineups, constellations, or signature weapons using this team’s KQM settings.'
              )}
            </Typography>
          )}
        </Box>
      </Box>

      {isSelecting ? (
        <SelectionBar
          count={selected.length}
          deletable={deletable.length}
          allTicked={allTicked}
          onTickAll={() =>
            tick(
              shown.map((r) => r.id),
              !allTicked
            )
          }
          onSearch={(anchor) => setSearching({ anchor, ids: selected })}
          onRun={() => {
            run(selected)
            setTicked(undefined)
          }}
          onDelete={() => removeAll(deletable)}
        />
      ) : (
        <VersionsFooter
          rootId={rootId}
          rows={all}
          toRun={all.filter(
            (r) => !r.fresh && !jobs.some((j) => j.id === r.id)
          )}
          onRun={run}
          onSearch={(anchor) =>
            setSearching(
              hasVersions
                ? {
                    anchor,
                    ids: versions.map((r) => r.id),
                    originalId: rootId,
                  }
                : { anchor, ids: [rootId] }
            )
          }
          onResume={queue}
        />
      )}

      {searching && (
        <VersionSearchPopover
          {...searching}
          onClose={() => setSearching(undefined)}
          onStart={(ids, search) => {
            queue(ids.map((id) => ({ id, search })))
            setTicked(undefined)
          }}
        />
      )}
      {creating && (
        <NewVersionDialog
          teamId={rootId}
          from={creating.from}
          edit={creating.edit}
          onClose={() => setCreating(undefined)}
          onEdit={(constellations, signature, name, keepTeammates) => {
            const id = creating.edit
            if (
              !id ||
              !editVersion(
                database,
                id,
                { i18n, gender },
                constellations,
                signature,
                name,
                keepTeammates
              )
            )
              return false
            redo(id)
            return true
          }}
          onCreate={({
            swaps,
            rotation,
            constellations,
            name,
            signature,
            showInTeams,
            keepTeammates,
            search,
          }) => {
            const id = createVersion(
              database,
              rootId,
              swaps,
              { i18n, gender },
              rotation,
              constellations,
              name,
              creating.from,
              signature,
              showInTeams,
              keepTeammates
            )
            if (id) queue([{ id, search }])
            return !!id
          }}
        />
      )}
      {combining && (
        <VersionCombosDialog
          teamId={rootId}
          onClose={() => setCombining(false)}
          onCreated={queue}
        />
      )}
    </Box>
  )
}
