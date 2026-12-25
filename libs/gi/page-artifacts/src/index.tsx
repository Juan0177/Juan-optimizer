import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  ListToolbar,
  NoMatches,
  PageHeader,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import {
  catTotal,
  filterFunction,
  sortFunction,
} from '@genshin-optimizer/common/util'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDisplayArtifact } from '@genshin-optimizer/gi/db-ui'
import {
  artifactSortKeys,
  type FilterOption,
} from '@genshin-optimizer/gi/schema'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import {
  AddArtInfo,
  ARTIFACT_CARD_HEIGHT,
  GEAR_CARD_WIDTH,
  ArtifactCard,
  ArtifactEditor,
  ArtifactFilterDisplay,
  ArtifactSetMultiAutocomplete,
  ArtifactSlotToggle,
  artifactFiltersOn,
  useDeleteGear,
} from '@genshin-optimizer/gi/ui'
import {
  artifactFilterConfigs,
  artifactSortConfigs,
  artifactSortMap,
} from '@genshin-optimizer/gi/util'
import AddIcon from '@mui/icons-material/Add'
import DifferenceIcon from '@mui/icons-material/Difference'
import { Box, Button, Skeleton } from '@mui/material'
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactBulkActions } from './ArtifactBulkActions'
import { ArtifactGuideButton } from './ArtifactGuide'
import DupModal from './DupModal'

export default function PageArtifact() {
  const database = useDatabase()
  const { t } = useTranslation([
    'artifact',
    'ui',
    'artifactNames_gen',
    'statKey_gen',
  ])
  const display = useDisplayArtifact()
  const { sortType, effFilter, ascending, filterOption } = display
  const [artifactIdToEdit, setArtifactIdToEdit] = useState<string>()
  const [showDup, onShowDup, onHideDup] = useBoolState(false)

  const setFilter = useCallback(
    (option: Partial<FilterOption>) =>
      database.displayArtifact.set({
        filterOption: {
          ...database.displayArtifact.get().filterOption,
          ...option,
        },
      }),
    [database]
  )
  const reset = () => database.displayArtifact.set({ action: 'reset' })

  const counts = useMemo(() => new Set<SubstatKey>(effFilter), [effFilter])
  const arts = useDataManagerValues(database.arts)
  // (the controls answer at once, the list follows)
  const wanted = useDeferredValue(display)
  const artIds = useMemo(() => {
    const effFilterSet = new Set<SubstatKey>(wanted.effFilter)
    return arts
      .filter(
        filterFunction(
          wanted.filterOption,
          artifactFilterConfigs({ effFilterSet })
        )
      )
      .sort(
        sortFunction(
          artifactSortMap[wanted.sortType] ?? [],
          wanted.ascending,
          artifactSortConfigs(effFilterSet)
        )
      )
      .map((art) => art.id)
  }, [arts, wanted])
  const setTotals = useMemo(() => {
    const shown = new Set(artIds)
    return catTotal(allArtifactSetKeys, (ct) =>
      arts.forEach(({ id, setKey }) => {
        ct[setKey].total++
        if (shown.has(id)) ct[setKey].current++
      })
    )
  }, [arts, artIds])

  const deleteGear = useDeleteGear()
  const card = useCallback(
    (id: string) => (
      <ArtifactCard
        artifactId={id}
        effFilter={counts}
        onClick={() => setArtifactIdToEdit(id)}
        onDelete={() => deleteGear({ artifactIds: [id] })}
        setLocation={(location) => database.arts.set(id, { location })}
        onLockToggle={() =>
          database.arts.set(id, ({ lock }) => ({ lock: !lock }))
        }
      />
    ),
    [database, counts, deleteGear]
  )
  const filtersOn = artifactFiltersOn(filterOption)

  return (
    <Box display="flex" flexDirection="column" gap={1.5}>
      <Suspense fallback={false}>
        <ArtifactEditor
          artifactIdToEdit={artifactIdToEdit}
          cancelEdit={() => setArtifactIdToEdit(undefined)}
          allowUpload
          allowEmpty
        />
      </Suspense>
      <Suspense fallback={false}>
        <DupModal
          show={showDup}
          onHide={onHideDup}
          setArtifactIdToEdit={setArtifactIdToEdit}
        />
      </Suspense>
      <PageHeader
        title={t('ui:tabs.artifacts')}
        count={arts.length}
        actions={
          <>
            <ArtifactGuideButton />
            {!!arts.length && (
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<DifferenceIcon />}
                onClick={onShowDup}
                sx={{
                  '& .MuiButton-startIcon': {
                    display: { xs: 'none', sm: 'inherit' },
                  },
                }}
              >
                {t('header.duplicates')}
              </Button>
            )}
            <Button
              sx={giCtaSx}
              startIcon={<AddIcon />}
              onClick={() => setArtifactIdToEdit('new')}
            >
              {t('header.add')}
            </Button>
          </>
        }
      />

      {!arts.length && <AddArtInfo onAdd={() => setArtifactIdToEdit('new')} />}

      {arts.length > 0 && (
        <ListToolbar
          shown={artIds.length}
          total={arts.length}
          onReset={filtersOn.any ? reset : undefined}
          filters={{
            title: t('filters.title'),
            active: filtersOn.panel,
            storageKey: 'artifactPage_moreFilters',
            children: (
              <Suspense fallback={<Skeleton variant="rounded" height={220} />}>
                <ArtifactFilterDisplay
                  inToolbar
                  filterOption={filterOption}
                  filterOptionDispatch={setFilter}
                  filteredIds={artIds}
                />
              </Suspense>
            ),
          }}
          end={
            <>
              <SortByButton
                sortKeys={[...artifactSortKeys]}
                value={sortType}
                onChange={(sortType) =>
                  database.displayArtifact.set({ sortType })
                }
                ascending={ascending}
                onChangeAsc={(ascending) =>
                  database.displayArtifact.set({ ascending })
                }
              />
              <ArtifactBulkActions artifactIds={artIds} />
            </>
          }
        >
          <ArtifactSetMultiAutocomplete
            toolbar
            size="small"
            totals={setTotals}
            artSetKeys={filterOption.artSetKeys}
            setArtSetKeys={(artSetKeys) => setFilter({ artSetKeys })}
            sx={{ width: { xs: '100%', sm: 300 } }}
          />
          <ArtifactSlotToggle
            value={filterOption.slotKeys}
            onChange={(slotKeys) => setFilter({ slotKeys })}
          />
        </ListToolbar>
      )}
      {arts.length > 0 && !artIds.length && (
        <NoMatches
          title={t('empty.noMatches', 'No matching artifacts')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={artIds}
        minWidth={GEAR_CARD_WIDTH}
        rowHeight={ARTIFACT_CARD_HEIGHT}
        fillsPage
      >
        {card}
      </VirtualGrid>
    </Box>
  )
}
