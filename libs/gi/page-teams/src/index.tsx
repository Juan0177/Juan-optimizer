import {
  useDataEntryBase,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  EmptyState,
  ListToolbar,
  ModalWrapper,
  NoMatches,
  notePendingNavigation,
  PageHeader,
  SearchField,
  SortByButton,
  useTitle,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import { filterFunction } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { TeamSortKey } from '@genshin-optimizer/gi/db'
import {
  teamSortKeys,
  validateCustomMultiTarget,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { preloadNamespaces } from '@genshin-optimizer/gi/i18n'
import type { TeamLinkJson } from '@genshin-optimizer/gi/team-link'
import {
  encodeTeamLink,
  TEAM_LINK_PARAM,
  TEAM_LINK_PATH,
  teamLinkFromText,
} from '@genshin-optimizer/gi/team-link'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamSlot } from '@genshin-optimizer/gi/ui'
import {
  CharacterMultiAutocomplete,
  CharacterMultiSelectionModal,
  CharacterName,
  iconAsset,
  kqmTheorycraftingEnabled,
  MoveGrip,
  NEW_TEAM_PARAM,
  newTeamOf,
  newTeamSlots,
  TEAM_SHARE_PATH,
  TeamCard,
  teamCardHeight,
  teamRowHeight,
  teamShareIdOf,
  useMoveMembers,
} from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddIcon from '@mui/icons-material/Add'
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import FileOpenIcon from '@mui/icons-material/FileOpen'
import GroupsIcon from '@mui/icons-material/Groups'
import PersonIcon from '@mui/icons-material/Person'
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded'
import UploadIcon from '@mui/icons-material/Upload'
import type { ButtonBaseProps, SxProps } from '@mui/material'
import {
  Alert,
  alpha,
  Box,
  Button,
  ButtonBase,
  CardContent,
  CardHeader,
  Divider,
  IconButton,
  Skeleton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { TeamGroup } from './TeamOrder'
import { groupTeams, moveTeam, savedTeamOrder } from './TeamOrder'
import { sortTeamIds, teamFilterConfigs } from './TeamSort'
import { useCurrentDps } from './useCurrentDps'
import { useTeamDrag } from './useTeamDrag'

/** The team being dragged (for its handle: the cards are not drawn again) */
const DraggedTeam = createContext<string | undefined>(undefined)
const sortKeys = teamSortKeys.filter(
  (key) => key !== 'kqmDps' || kqmTheorycraftingEnabled
)
/** A pressed button of the toolbar */
const pressedSx = {
  borderColor: alpha(giTokens.gold, 0.55),
  bgcolor: alpha(giTokens.gold, 0.12),
  color: giTokens.goldLight,
} as const

export default function PageTeams() {
  // The team cards also use 'statKey_gen'; fetch it together with the page's namespaces.
  preloadNamespaces(['statKey_gen', 'elementalResonance_gen'])
  const { t } = useTranslation([
    'page_team',
    'page_teams',
    // Always load these 2 so character names are loaded for searching/sorting
    'charNames_gen',
  ])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const navigate = useNavigate()
  const location = useLocation()

  // Account for the case of switching from a team -> teams page, since they have the same base /teams url
  useTitle()

  const openTeam = useCallback(
    (teamId: string, characterKey?: CharacterKey) => {
      // the team page takes a moment to render: show the progress bar meanwhile
      notePendingNavigation()
      navigate(`${teamId}${characterKey ? `/${characterKey}` : ''}`)
    },
    [navigate]
  )
  /** Who is in the new team being picked so far (undefined: none is) */
  const [newTeam, setNewTeam] = useState<TeamSlot[]>()
  const onAdd = () => setNewTeam(newTeamSlots())
  const [params, setParams] = useSearchParams()
  const asked = params.get(NEW_TEAM_PARAM)
  useEffect(() => {
    if (asked === null) return
    setNewTeam(newTeamSlots(asked))
    // (once: coming back to the page later is not asking for it again)
    setParams({}, { replace: true })
  }, [asked, setParams])
  const [showImport, onShowImport, onHideImportModal] = useBoolState()
  const [data, setData] = useState('')
  // why the pasted data could not be imported (shown in the dialog, which stays open)
  const [importError, setImportError] = useState<string>()
  const onHideImport = useCallback(() => {
    setImportError(undefined)
    onHideImportModal()
  }, [onHideImportModal])
  // Automatically open the import modal if the state indicates to do so
  useEffect(() => {
    if (location.state?.openImportModal) {
      setData(location.state?.teamData)
      onShowImport()
    }
  }, [location.state, onShowImport, setData])
  // a team file (from Export team → Save as file): imported as it is read
  const importFile = (file: File | undefined) => {
    if (!file) return
    setImportError(undefined)
    file.text().then(
      (text) => importData(text),
      () => setImportError(t('importForm.error.json'))
    )
  }
  const importData = (text: string) => {
    const shareId = teamShareIdOf(text)
    if (shareId) {
      onHideImport()
      navigate(`${TEAM_SHARE_PATH}/${shareId}`)
      return
    }
    // a team link (from another site), or its JSON: opened on the import page
    const linked = teamLinkFromText(text)
    if (linked) {
      onHideImport()
      navigate(
        `${TEAM_LINK_PATH}?${TEAM_LINK_PARAM}=${encodeTeamLink(linked as TeamLinkJson)}`
      )
      return
    }
    let dataObj: unknown
    try {
      dataObj = JSON.parse(text)
    } catch {
      setImportError(
        t(
          'importForm.error.json',
          'This is not a team’s JSON: paste the whole text Export team copied, or open the file it saved.'
        )
      )
      return
    }
    try {
      const imported = database.teams.import(dataObj)
      if (imported) {
        countUse('team-import')
        setData('')
        onHideImport()
        navigate(imported)
        return
      }
    } catch (e) {
      console.error(e)
    }
    // (a character's multi-target setup, copied from its Optimize tab: imported there, not here)
    setImportError(
      validateCustomMultiTarget(dataObj)
        ? t('importForm.error.multiOpt')
        : t('importForm.error.verifi')
    )
  }
  const displayTeam = useDataEntryBase(database.displayTeam)
  const {
    sortType,
    ascending,
    charKeys,
    showVersions,
    teamOrder,
    listView,
    groupByOnField,
    closedGroups,
  } = displayTeam

  const [searchTerm, setSearchTerm] = useState(displayTeam.searchTerm)
  const deferredSearchTerm = useDeferredValue(searchTerm)
  useEffect(() => {
    // (only a change: opening the page would otherwise save, and stop the other tabs)
    if (database.displayTeam.get().searchTerm !== deferredSearchTerm)
      database.displayTeam.set({ searchTerm: deferredSearchTerm })
  }, [database, deferredSearchTerm])

  const teamsDirty = useDataManagerValues(database.teams)
  const { visibleBaseIds, hiddenVersionCount } = useMemo(() => {
    const allKeys = teamsDirty ? database.teams.keys : []
    let hidden = 0
    const visible: string[] = []
    for (const id of allKeys) {
      const isHidden = database.teams.isHiddenVersion(id)
      if (isHidden) hidden++
      if (showVersions || !isHidden) visible.push(id)
    }
    return { visibleBaseIds: visible, hiddenVersionCount: hidden }
  }, [teamsDirty, database, showVersions])
  const totalTeamNum = visibleBaseIds.length
  const currentDps = useCurrentDps(visibleBaseIds, sortType === 'currentDps')
  const groups = useMemo((): TeamGroup[] => {
    // (the DPS worked out meanwhile are read from it too: once all are there)
    void currentDps.settled
    const ids =
      // (the player's own order is read from the database: again once it changes)
      teamOrder &&
      sortTeamIds(
        database,
        visibleBaseIds.filter(
          filterFunction(
            { charKeys, name: deferredSearchTerm },
            teamFilterConfigs(database)
          )
        ),
        sortType,
        ascending
      )
    return groupByOnField
      ? groupTeams(database, ids, (key) =>
          t(`charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`)
        )
      : [{ key: undefined, ids }]
  }, [
    visibleBaseIds,
    database,
    charKeys,
    deferredSearchTerm,
    sortType,
    ascending,
    teamOrder,
    groupByOnField,
    currentDps.settled,
    gender,
    t,
  ])
  const lists = useMemo(() => groups.map(({ ids }) => ids), [groups])
  // (a search shows what it finds in folded groups too)
  const foldable = groupByOnField && !deferredSearchTerm
  const isClosed = (key: TeamGroup['key']) =>
    foldable && closedGroups.includes(key ?? 'none')
  const toggleGroup = (key: TeamGroup['key']) => {
    const group = key ?? 'none'
    database.displayTeam.set({
      closedGroups: closedGroups.includes(group)
        ? closedGroups.filter((k) => k !== group)
        : [...closedGroups, group],
    })
  }
  const firstOpen = groups.findIndex(({ key }) => !isClosed(key))
  const filteredTeamIds = useMemo(() => lists.flat(), [lists])
  const chooseSort = (chosen: TeamSortKey) => {
    countUse('team-sort')
    database.displayTeam.set({
      sortType: chosen,
      // the player's own order starts as the one the list had
      ...(chosen === 'custom' &&
        !teamOrder.length && {
          teamOrder: sortTeamIds(
            database,
            database.teams.keys,
            sortType,
            ascending
          ),
        }),
    })
  }
  const ownOrder = sortType === 'custom'
  /** Said once a team is moved, for who can't see it */
  const [moved, setMoved] = useState('')
  const { ref, dragId, heldId, preview, handleProps } = useTeamDrag({
    on: ownOrder,
    lists,
    move: (order, id, overId) => {
      const from = order ?? savedTeamOrder(database)
      const place = new Map(from.map((id, i) => [id, i]))
      const listed = [...(lists.find((ids) => ids.includes(id)) ?? [])].sort(
        (a, b) => place.get(a)! - place.get(b)!
      )
      return moveTeam(from, listed, id, overId)
    },
    onMoved: (order, id) => {
      database.displayTeam.set({ teamOrder: order })
      const place = new Map(order.map((id, i) => [id, i]))
      const list = lists.find((ids) => ids.includes(id)) ?? []
      setMoved(
        t('page_teams:order.moved', {
          defaultValue: '{{name}} is now {{place}} of {{total}}',
          name: database.teams.get(id)?.name,
          place: list.filter((o) => place.get(o)! <= place.get(id)!).length,
          total: list.length,
        })
      )
    },
  })
  const { moveMembers, said } = useMoveMembers()
  const clearFilters = () => {
    setSearchTerm('')
    database.displayTeam.set({ searchTerm: '', charKeys: [] })
  }
  const card = useCallback(
    (teamId: string) => (
      <Suspense
        fallback={<Skeleton variant="rectangular" width="100%" height="100%" />}
      >
        <TeamCard
          teamId={teamId}
          bgt="light"
          row={listView}
          showCost={sortType === 'teamCost'}
          showCurrentDps={
            sortType === 'currentDps' && (currentDps.working ? 'working' : true)
          }
          handle={
            ownOrder && (
              <MoveHandle
                teamId={teamId}
                name={database.teams.get(teamId)?.name ?? ''}
                {...handleProps(teamId)}
              />
            )
          }
          onMoveMembers={(members) => moveMembers(teamId, members)}
          onClick={(characterKey) => openTeam(teamId, characterKey)}
        />
      </Suspense>
    ),
    // (teamsDirty: a card counts its team's versions)
    [
      openTeam,
      moveMembers,
      teamsDirty,
      database,
      listView,
      sortType,
      ownOrder,
      handleProps,
      currentDps.found,
      currentDps.working,
    ]
  )

  return (
    <Box display="flex" flexDirection="column" gap={1.5}>
      <PageHeader
        title={t('ui:tabs.teams')}
        count={totalTeamNum}
        actions={
          <>
            <Button
              variant="outlined"
              color="inherit"
              startIcon={<UploadIcon />}
              onClick={onShowImport}
            >
              {t('page_teams:header.import')}
            </Button>
            <Button sx={giCtaSx} startIcon={<AddIcon />} onClick={onAdd}>
              {t('page_teams:header.create')}
            </Button>
          </>
        }
      />
      {totalTeamNum > 0 && (
        <ListToolbar
          shown={filteredTeamIds.length}
          total={totalTeamNum}
          onReset={searchTerm || charKeys.length ? clearFilters : undefined}
          end={
            <>
              {hiddenVersionCount > 0 && (
                <Tooltip
                  describeChild
                  title={t(
                    'page_teams:toolbar.showVersionsTip',
                    'Variants stay hidden here by default; toggle to include them, or show single ones from their team’s variants.'
                  )}
                >
                  <Button
                    size="small"
                    variant="outlined"
                    color="inherit"
                    aria-pressed={showVersions}
                    startIcon={<CallSplitRoundedIcon />}
                    onClick={() =>
                      database.displayTeam.set({ showVersions: !showVersions })
                    }
                    sx={{
                      height: 36,
                      px: 1.5,
                      flexGrow: { xs: 1, sm: 0 },
                      ...(showVersions && pressedSx),
                    }}
                  >
                    {t('page_teams:toolbar.versions', {
                      defaultValue: 'Variants ({{count}})',
                      count: hiddenVersionCount,
                    })}
                  </Button>
                </Tooltip>
              )}
              <Box
                sx={{
                  display: 'flex',
                  gap: 1,
                  // (on a phone as wide as the fields above)
                  '&, & > .MuiButtonGroup-root, & > .MuiButtonGroup-root > :first-of-type':
                    { flexGrow: { xs: 1, sm: 0 } },
                }}
              >
                <SortByButton
                  sortKeys={sortKeys}
                  value={sortType}
                  onChange={chooseSort}
                  noDirection={ownOrder}
                  ascending={ascending}
                  onChangeAsc={(ascending: boolean) =>
                    database.displayTeam.set({ ascending })
                  }
                />
                <ViewToggle
                  label={t('page_teams:toolbar.group', 'Group by on-field DPS')}
                  on={groupByOnField}
                  onClick={() => {
                    if (!groupByOnField) countUse('team-groups')
                    database.displayTeam.set({
                      groupByOnField: !groupByOnField,
                    })
                  }}
                >
                  <PersonIcon />
                </ViewToggle>
                {/* (narrower: one team a row already) */}
                <ViewToggle
                  label={t('page_teams:toolbar.list', 'One team per row')}
                  on={listView}
                  onClick={() =>
                    database.displayTeam.set({ listView: !listView })
                  }
                  sx={{ display: { xs: 'none', lg: 'inline-flex' } }}
                >
                  <TableRowsRoundedIcon />
                </ViewToggle>
              </Box>
            </>
          }
        >
          <SearchField
            autoFocus
            value={searchTerm}
            onChange={setSearchTerm}
            label={t('page_teams:toolbar.search', 'Search teams')}
          />
          <CharacterMultiAutocomplete
            teamIds={filteredTeamIds}
            allTeamIds={visibleBaseIds}
            charKeys={charKeys}
            setCharKey={(charKeys) => database.displayTeam.set({ charKeys })}
            acProps={{
              size: 'small',
              pictureTags: true,
              placeholder: t(
                'page_teams:toolbar.members',
                'Characters in the team'
              ),
              sx: { width: { xs: '100%', sm: 320 } },
            }}
          />
        </ListToolbar>
      )}

      <Suspense fallback={false}>
        <CharacterMultiSelectionModal
          newTeam={newTeam}
          show={!!newTeam}
          onHide={() => setNewTeam(undefined)}
          onSelect={(chosen) => {
            countUse('team-new')
            openTeam(
              newTeamOf(
                database,
                chosen.flatMap((key) => key || [])
              )
            )
          }}
        />
      </Suspense>
      <ModalWrapper open={showImport} onClose={onHideImport}>
        <CardThemed
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            importFile(e.dataTransfer.files[0])
          }}
        >
          <CardHeader title={t('importForm.title')} />
          <Divider />
          <CardContent
            sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
          >
            <Typography>{t('importForm.desc')}</Typography>
            <TextField
              fullWidth
              label={t('importForm.label')}
              placeholder={t('importForm.placeholder')}
              value={data}
              onChange={(e) => {
                setData(e.target.value)
                setImportError(undefined)
              }}
              multiline
              rows={4}
            />
            {importError && <Alert severity="error">{importError}</Alert>}
            <Box
              sx={{
                display: 'flex',
                gap: 1,
                flexWrap: 'wrap',
                justifyContent: 'space-between',
              }}
            >
              <Button
                component="label"
                variant="outlined"
                color="inherit"
                startIcon={<FileOpenIcon />}
              >
                {t('importForm.openFile', 'Open a team file')}
                <input
                  hidden
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    // (the same file can be chosen again)
                    e.target.value = ''
                    importFile(file)
                  }}
                />
              </Button>
              <Button
                startIcon={<UploadIcon />}
                disabled={!data}
                onClick={() => importData(data)}
              >
                {t('importForm.importBtn')}
              </Button>
            </Box>
          </CardContent>
        </CardThemed>
      </ModalWrapper>
      {totalTeamNum === 0 && (
        <EmptyState
          icon={<GroupsIcon />}
          title={t('page_teams:empty.title')}
          description={t('page_teams:empty.description')}
          actions={
            <>
              <Button onClick={onAdd} startIcon={<AddIcon />}>
                {t('page_teams:empty.create')}
              </Button>
              <Button
                variant="outlined"
                color="inherit"
                onClick={onShowImport}
                startIcon={<UploadIcon />}
              >
                {t('page_teams:empty.import')}
              </Button>
            </>
          }
        />
      )}
      {totalTeamNum > 0 && !filteredTeamIds.length && (
        <NoMatches
          title={t('page_teams:empty.noMatches', 'No matching teams')}
          onClear={clearFilters}
        />
      )}
      <Box
        ref={ref}
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          // (else the browser scrolls along with a card that changes its place)
          ...(ownOrder && { overflowAnchor: 'none' }),
          ...(dragId && {
            [`& [data-grid-id="${dragId}"]`]: {
              position: 'relative',
              zIndex: 1,
              '& [data-team-card]': {
                outline: `2px solid ${giTokens.gold}`,
                bgcolor: giTokens.panelRaised,
              },
            },
          }),
        }}
      >
        <DraggedTeam.Provider value={dragId}>
          {groups.map(({ key, ids }, i) => (
            <Group
              key={key ?? ''}
              titled={groupByOnField}
              characterKey={key}
              count={ids.length}
              closed={isClosed(key)}
              onToggle={foldable ? () => toggleGroup(key) : undefined}
            >
              <VirtualGrid
                ids={ids}
                minWidth={listView ? Number.POSITIVE_INFINITY : 520}
                rowHeight={listView ? teamRowHeight : teamCardHeight}
                gap={listView ? 10 : 16}
                fillsPage={i === firstOpen}
                moving={
                  heldId && ids.includes(heldId)
                    ? {
                        id: heldId,
                        order: preview?.filter((id) => ids.includes(id)) ?? ids,
                      }
                    : undefined
                }
              >
                {card}
              </VirtualGrid>
            </Group>
          ))}
        </DraggedTeam.Provider>
      </Box>
      <Box role="status" sx={visuallyHidden}>
        {moved}
      </Box>
      {said}
    </Box>
  )
}

function ViewToggle({
  label,
  on,
  onClick,
  children,
  sx,
}: {
  label: string
  on: boolean
  onClick: () => void
  children: ReactNode
  sx?: SxProps
}) {
  return (
    <Tooltip title={label}>
      <IconButton
        aria-label={label}
        aria-pressed={on}
        onClick={onClick}
        sx={{
          width: 36,
          height: 36,
          borderRadius: 1,
          border: `1px solid ${giTokens.hairlineStrong}`,
          color: 'text.secondary',
          '& svg': { fontSize: 19 },
          '&:hover': {
            bgcolor: alpha(giTokens.parchment, 0.05),
            color: 'text.primary',
          },
          ...(on && {
            ...pressedSx,
            '&:hover': { bgcolor: alpha(giTokens.gold, 0.18) },
          }),
          ...sx,
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  )
}

/** Moves its team in the player's own order: dragged, or with the arrow keys */
function MoveHandle({
  teamId,
  name,
  ...props
}: { teamId: string; name: string } & ButtonBaseProps) {
  const { t } = useTranslation('page_teams')
  return (
    <MoveGrip
      {...props}
      data-team-handle=""
      label={t('card.move', { defaultValue: 'Move {{name}}', name })}
      held={useContext(DraggedTeam) === teamId}
      sx={{ ml: -1.25 }}
    />
  )
}

const groupHeadSx = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 1.25,
  minHeight: 36,
  '& > svg': {
    color: 'text.secondary',
    transition: 'transform 160ms ease',
    '&[data-closed="true"]': { transform: 'rotate(-90deg)' },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  },
  '&:hover > svg': { color: 'text.primary' },
} as const
const groupToggleSx = {
  position: 'static',
  font: 'inherit',
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: '-4px -6px',
    borderRadius: 2,
  },
  '&:hover::after': { bgcolor: alpha(giTokens.parchment, 0.04) },
  '&:focus-visible::after': { outline: `2px solid ${giTokens.gold}` },
} as const

/** The teams of one on-field DPS (`characterKey` undefined: those without members), or all */
function Group({
  titled,
  characterKey,
  count,
  closed,
  onToggle,
  children,
}: {
  titled: boolean
  characterKey: CharacterKey | undefined
  count: number
  /** Only its heading shows */
  closed: boolean
  /** Folds and unfolds it (absent: it stays open) */
  onToggle?: () => void
  children: ReactNode
}) {
  const { t } = useTranslation(['page_teams', 'charNames_gen'])
  const { gender } = useDBMeta()
  if (!titled) return <Box>{children}</Box>
  const name = characterKey ? (
    <CharacterName characterKey={characterKey} gender={gender} />
  ) : (
    t('order.noMembers', 'No members yet')
  )
  return (
    <Box
      component="section"
      aria-label={
        characterKey
          ? t(
              `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`,
              characterKey
            )
          : t('order.noMembers', 'No members yet')
      }
    >
      <Box sx={{ ...groupHeadSx, ...(!closed && { mb: 1.25 }) }}>
        {characterKey && (
          <Box
            component="img"
            alt=""
            src={iconAsset(characterKey, gender)}
            sx={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              objectFit: 'cover',
              bgcolor: giTokens.panelRaised,
              boxShadow: `0 0 0 1px ${giTokens.hairlineStrong}`,
            }}
          />
        )}
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
          {onToggle ? (
            // (its area is the whole row)
            <ButtonBase
              onClick={onToggle}
              aria-expanded={!closed}
              disableRipple
              sx={groupToggleSx}
            >
              {name}
            </ButtonBase>
          ) : (
            name
          )}
        </Typography>
        <Typography color="text.secondary" sx={{ fontSize: '0.875rem' }}>
          {t('order.groupCount', {
            defaultValue: '{{count}} teams',
            defaultValue_one: '{{count}} team',
            count,
          })}
        </Typography>
        <Box sx={{ flexGrow: 1, height: '1px', bgcolor: giTokens.hairline }} />
        {onToggle && <ExpandMoreRoundedIcon data-closed={closed} />}
      </Box>
      {!closed && children}
    </Box>
  )
}
