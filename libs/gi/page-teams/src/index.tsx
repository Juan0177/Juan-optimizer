import {
  useDataEntryBase,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import {
  useBoolState,
  useMediaQueryUp,
} from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  EmptyState,
  ModalWrapper,
  notePendingNavigation,
  PageHeader,
  SortByButton,
  useInfScroll,
  useTitle,
} from '@genshin-optimizer/common/ui'
import { filterFunction } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamSortKey } from '@genshin-optimizer/gi/db'
import {
  teamSortKeys,
  validateCustomMultiTarget,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { preloadNamespaces } from '@genshin-optimizer/gi/i18n'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamLinkJson } from '@genshin-optimizer/gi/ui'
import {
  CharacterMultiAutocomplete,
  CharacterName,
  encodeTeamLink,
  iconAsset,
  TEAM_LINK_PARAM,
  TEAM_LINK_PATH,
  TeamCard,
  teamLinkFromText,
} from '@genshin-optimizer/gi/ui'
import AddIcon from '@mui/icons-material/Add'
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import FileOpenIcon from '@mui/icons-material/FileOpen'
import GroupsIcon from '@mui/icons-material/Groups'
import PersonIcon from '@mui/icons-material/Person'
import SearchIcon from '@mui/icons-material/Search'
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
  InputAdornment,
  Skeleton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ChangeEvent, ReactNode } from 'react'
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import type { TeamGroup } from './TeamOrder'
import { groupTeams, moveTeam, savedTeamOrder } from './TeamOrder'
import { sortTeamIds, teamFilterConfigs } from './TeamSort'
import { useTeamDrag } from './useTeamDrag'

const numToShowMap = { xs: 6, sm: 12, md: 18, lg: 24, xl: 24 }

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
  const navigate = useNavigate()
  const location = useLocation()

  // Account for the case of switching from a team -> teams page, since they have the same base /teams url
  useTitle()

  const onAdd = () => {
    const newid = database.teams.new()
    // the new team page opens its member picker straight away
    navigate(newid, { state: { openQuickSetup: true } })
  }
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
    } catch (e) {
      console.error(e)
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
  const groups = useMemo((): TeamGroup[] => {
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
      ? groupTeams(database, ids)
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
  ])
  const filteredTeamIds = useMemo(() => groups.flatMap((g) => g.ids), [groups])
  const [moved, setMoved] = useState('')
  const lists = useMemo(() => groups.map((g) => g.ids), [groups])
  const teamDrag = useTeamDrag({
    lists,
    move: (order, id, overId) => {
      const from = order ?? savedTeamOrder(database)
      const list = lists.find((ids) => ids.includes(id)) ?? []
      const place = new Map(from.map((id, i) => [id, i]))
      const listed = [...list].sort((a, b) => place.get(a)! - place.get(b)!)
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
  const chooseSort = (sortType: TeamSortKey) =>
    database.displayTeam.set({
      sortType,
      // the player's own order starts as the one the list had
      ...(sortType === 'custom' &&
        !teamOrder.length && {
          teamOrder: sortTeamIds(
            database,
            database.teams.keys,
            displayTeam.sortType,
            ascending
          ),
        }),
    })
  const brPt = useMediaQueryUp()

  const { numShow, setTriggerElement } = useInfScroll(
    numToShowMap[brPt],
    filteredTeamIds.length
  )

  const teamsShown = Math.min(numShow, filteredTeamIds.length)
  const groupsToShow = useMemo(() => {
    let left = numShow
    return groups.flatMap((group) => {
      const ids = group.ids.slice(0, Math.max(0, left))
      left -= group.ids.length
      return ids.length ? [{ ...group, ids, count: group.ids.length }] : []
    })
  }, [groups, numShow])
  const previewPlace = useMemo(
    () => new Map(teamDrag.preview?.map((id, i) => [id, i])),
    [teamDrag.preview]
  )

  const filtered = filteredTeamIds.length !== totalTeamNum

  return (
    <Box display="flex" flexDirection="column" gap={2}>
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
      {/* one quiet row: find a team by name or by who is in it, then order the list (once there
          are teams to find) */}
      <Box
        sx={{
          display: totalTeamNum ? 'flex' : 'none',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <TextField
          autoFocus={brPt !== 'xs' && brPt !== 'sm'}
          size="small"
          value={searchTerm}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
            setSearchTerm(e.target.value)
          }
          placeholder={t('page_teams:toolbar.search', 'Search teams')}
          inputProps={{ 'aria-label': t('searchLabel.team') }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
          sx={{ width: { xs: '100%', sm: 280 } }}
        />
        <CharacterMultiAutocomplete
          teamIds={filteredTeamIds}
          allTeamIds={visibleBaseIds}
          charKeys={charKeys}
          setCharKey={(charKeys) => database.displayTeam.set({ charKeys })}
          acProps={{
            size: 'small',
            sx: { flexGrow: 1, minWidth: 240, maxWidth: { lg: 560 } },
          }}
        />
        <Box
          sx={{
            ml: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            flexWrap: 'wrap',
          }}
        >
          {filtered && (
            <Typography color="text.secondary" sx={{ fontSize: '0.875rem' }}>
              {t('page_teams:toolbar.filtered', {
                defaultValue: '{{count}} of {{total}} teams',
                count: filteredTeamIds.length,
                total: totalTeamNum,
              })}
            </Typography>
          )}
          {hiddenVersionCount > 0 && (
            <Tooltip
              title={t(
                'page_teams:toolbar.showVersionsTip',
                'Variants stay hidden here by default; toggle to include them or pin individual ones from Versions.'
              )}
            >
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                aria-pressed={showVersions}
                startIcon={
                  <CallSplitRoundedIcon sx={{ fontSize: '17px !important' }} />
                }
                onClick={() =>
                  database.displayTeam.set({ showVersions: !showVersions })
                }
                sx={{
                  height: 36,
                  px: 1.5,
                  textTransform: 'none',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                  borderColor: showVersions
                    ? alpha(giTokens.gold, 0.55)
                    : giTokens.hairlineStrong,
                  bgcolor: showVersions
                    ? alpha(giTokens.gold, 0.12)
                    : 'transparent',
                  color: showVersions ? giTokens.goldLight : 'text.secondary',
                  '&:hover': {
                    borderColor: showVersions
                      ? giTokens.gold
                      : giTokens.hairlineStrong,
                    bgcolor: showVersions
                      ? alpha(giTokens.gold, 0.18)
                      : alpha(giTokens.parchment, 0.05),
                    color: showVersions ? giTokens.goldLight : 'text.primary',
                  },
                }}
              >
                {t('page_teams:toolbar.showVersions', {
                  defaultValue: 'Show versions ({{count}})',
                  count: hiddenVersionCount,
                })}
              </Button>
            </Tooltip>
          )}
          <SortByButton
            size="small"
            sortKeys={[...teamSortKeys]}
            value={sortType}
            onChange={chooseSort}
            noDirection={sortType === 'custom'}
            ascending={ascending}
            onChangeAsc={(ascending: boolean) =>
              database.displayTeam.set({ ascending })
            }
          />
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            <ViewToggle
              label={t('page_teams:toolbar.group', 'Group by on-field DPS')}
              on={groupByOnField}
              onClick={() =>
                database.displayTeam.set({ groupByOnField: !groupByOnField })
              }
            >
              <PersonIcon />
            </ViewToggle>
            {/* (narrower: one team a row already) */}
            <ViewToggle
              label={t('page_teams:toolbar.list', 'One team per row')}
              on={listView}
              onClick={() => database.displayTeam.set({ listView: !listView })}
              sx={{ display: { xs: 'none', lg: 'inline-flex' } }}
            >
              <TableRowsRoundedIcon />
            </ViewToggle>
          </Box>
        </Box>
      </Box>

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
      {totalTeamNum > 0 && filteredTeamIds.length === 0 && (
        <EmptyState
          icon={<SearchIcon />}
          title={t('page_teams:empty.noMatches', 'No matching teams')}
          description={t(
            'page_teams:empty.noMatchesDesc',
            'Try a different name or clear the selected characters.'
          )}
          actions={
            <Button
              onClick={() => {
                setSearchTerm('')
                database.displayTeam.set({ searchTerm: '', charKeys: [] })
              }}
            >
              {t('page_teams:empty.clear', 'Clear filters')}
            </Button>
          }
        />
      )}
      <Suspense
        fallback={
          <Skeleton
            variant="rectangular"
            sx={{ width: '100%', height: '100%', minHeight: 5000 }}
          />
        }
      >
        <Box
          ref={teamDrag.ref}
          sx={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          {groupsToShow.map(({ key, ids, count }) => (
            <Box
              key={key ?? ''}
              component="section"
              aria-label={
                groupByOnField
                  ? key
                    ? t(`charNames_gen:${key}`)
                    : t('page_teams:order.noMembers', 'No members yet')
                  : undefined
              }
            >
              {groupByOnField && (
                <GroupHeader characterKey={key} count={count} />
              )}
              {/* auto-fill: a wider page gets more cards per row, not wider cards */}
              <Box
                sx={{
                  display: 'grid',
                  gap: listView ? 1.25 : 2,
                  gridTemplateColumns: listView
                    ? 'minmax(0, 1fr)'
                    : 'repeat(auto-fill, minmax(min(520px, 100%), 1fr))',
                }}
              >
                {ids.map((tid) => (
                  <Box
                    key={tid}
                    data-team-id={tid}
                    style={{ order: previewPlace.get(tid) }}
                    sx={{
                      minWidth: 0,
                      borderRadius: 2,
                      ...(teamDrag.dragId === tid && {
                        zIndex: 1,
                        outline: `2px solid ${giTokens.gold}`,
                        outlineOffset: 2,
                        boxShadow: '0 14px 34px rgba(0, 0, 0, 0.55)',
                      }),
                    }}
                  >
                    <Suspense
                      fallback={
                        <Skeleton
                          variant="rectangular"
                          width="100%"
                          height={150}
                        />
                      }
                    >
                      <TeamCard
                        teamId={tid}
                        bgt="light"
                        row={listView}
                        showCost={sortType === 'teamCost'}
                        handle={
                          sortType === 'custom' && (
                            <MoveHandle
                              name={database.teams.get(tid)?.name ?? ''}
                              dragging={teamDrag.dragId === tid}
                              {...teamDrag.handleProps(tid)}
                            />
                          )
                        }
                        onClick={(cid) => {
                          // the team page takes a moment to render: show the progress bar meanwhile
                          notePendingNavigation()
                          navigate(`${tid}${cid ? `/${cid}` : ''}`)
                        }}
                      />
                    </Suspense>
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
          <Box role="status" sx={visuallyHidden}>
            {moved}
          </Box>
        </Box>
      </Suspense>
      {filteredTeamIds.length !== teamsShown && (
        <Skeleton
          ref={(node) => {
            if (!node) return
            setTriggerElement(node)
          }}
          sx={{ borderRadius: 1 }}
          variant="rectangular"
          width="100%"
          height={100}
        />
      )}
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
          border: `1px solid ${on ? alpha(giTokens.gold, 0.55) : giTokens.hairlineStrong}`,
          bgcolor: on ? alpha(giTokens.gold, 0.12) : 'transparent',
          color: on ? giTokens.goldLight : 'text.secondary',
          '& svg': { fontSize: 19 },
          '&:hover': {
            bgcolor: on
              ? alpha(giTokens.gold, 0.18)
              : alpha(giTokens.parchment, 0.05),
            color: on ? giTokens.goldLight : 'text.primary',
          },
          ...sx,
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  )
}

function MoveHandle({
  name,
  dragging,
  ...props
}: { name: string; dragging: boolean } & ButtonBaseProps) {
  const { t } = useTranslation('page_teams')
  return (
    <Tooltip
      title={
        dragging
          ? ''
          : t('card.moveTip', 'Drag to move, or press the arrow keys')
      }
    >
      <ButtonBase
        {...props}
        disableRipple
        data-team-handle=""
        aria-label={t('card.move', { defaultValue: 'Move {{name}}', name })}
        sx={{
          alignSelf: 'center',
          width: 32,
          height: 40,
          ml: -1.25,
          mr: 0.25,
          flexShrink: 0,
          borderRadius: 1,
          color: dragging ? giTokens.goldLight : 'text.secondary',
          cursor: dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          '&:hover': { color: giTokens.goldLight },
          '&.Mui-focusVisible': { outline: `2px solid ${giTokens.gold}` },
        }}
      >
        <DragIndicatorIcon />
      </ButtonBase>
    </Tooltip>
  )
}

function GroupHeader({
  characterKey,
  count,
}: {
  characterKey: CharacterKey | undefined
  count: number
}) {
  const { t } = useTranslation('page_teams')
  const { gender } = useDBMeta()
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.25 }}>
      {characterKey && (
        <Box
          component="img"
          alt=""
          src={iconAsset(characterKey, gender)}
          sx={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            objectFit: 'cover',
            bgcolor: giTokens.panelRaised,
            boxShadow: `0 0 0 1px ${giTokens.hairlineStrong}`,
          }}
        />
      )}
      <Typography component="h2" sx={{ fontWeight: 650, fontSize: '1.125rem' }}>
        {characterKey ? (
          <CharacterName characterKey={characterKey} gender={gender} />
        ) : (
          t('order.noMembers', 'No members yet')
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
    </Box>
  )
}
