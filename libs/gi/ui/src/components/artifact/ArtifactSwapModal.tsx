import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import {
  useBoolState,
  useOpenedOnce,
} from '@genshin-optimizer/common/react-util'
import {
  ListToolbar,
  NoMatches,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import {
  catTotal,
  filterFunction,
  sortFunction,
} from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  type ArtifactSlotKey,
  allArtifactSetKeys,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import {
  useDatabase,
  useDisplayArtifact,
  useTeammateGear,
} from '@genshin-optimizer/gi/db-ui'
import {
  artifactSortKeys,
  type FilterOption,
  initialFilterOption,
} from '@genshin-optimizer/gi/schema'
import {
  artifactFilterConfigs,
  artifactSortConfigs,
  artifactSortMap,
} from '@genshin-optimizer/gi/util'
import AddIcon from '@mui/icons-material/Add'
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline'
import { Button, Skeleton } from '@mui/material'
import {
  Suspense,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { GearRatingContext } from '../../context'
import { CompareBuildWrapper } from '../build/CompareBuildWrapper'
import { ARTIFACT_CARD_HEIGHT, GEAR_CARD_WIDTH } from '../gear/GearCard'
import { NowTag, SwapChoice, SwapDialog } from '../gear/SwapDialog'
import { ArtifactCard } from './ArtifactCard'
import { ArtifactFilterDisplay } from './ArtifactFilterDisplay'
import { ArtifactSetMultiAutocomplete } from './ArtifactSetMultiAutocomplete'
import { artifactFiltersOn } from './artifactFiltersOn'
import { ArtifactEditor } from './editor'

type ArtifactSwapModalProps = {
  artId: string
  onChangeId: (id: string | null) => void
  slotKey: ArtifactSlotKey
  show: boolean
  onClose: () => void
}
/**
 * Mounted on first open: every equipped artifact has one, and closed it would still filter the whole
 * inventory each time the build around it renders.
 */
export function ArtifactSwapModal(props: ArtifactSwapModalProps) {
  return useOpenedOnce(props.show) ? (
    <ArtifactSwapModalContent {...props} />
  ) : null
}
function ArtifactSwapModalContent({
  artId,
  onChangeId,
  slotKey,
  show,
  onClose,
}: ArtifactSwapModalProps) {
  const { t } = useTranslation(['page_character', 'artifact', 'statKey_gen'])
  const database = useDatabase()
  const teammates = useTeammateGear()
  const [showEditor, onShowEditor, onHideEditor] = useBoolState(false)

  const noFilter = useMemo(
    () => ({ ...initialFilterOption(), slotKeys: [slotKey] }),
    [slotKey]
  )
  const [filterOption, setFilterOption] = useState<FilterOption>(noFilter)
  const setFilter = useCallback(
    (option: Partial<FilterOption>) =>
      setFilterOption((state) => ({
        ...state,
        ...option,
        slotKeys: [slotKey],
      })),
    [slotKey]
  )
  // (the best for this character first; without a rating as on the Artifacts page, which changing
  // it here leaves alone)
  const { effFilter, ...page } = useDisplayArtifact()
  const useful = useContext(GearRatingContext)?.counts
  const rated = !!useful?.size
  const [sortType, setSortType] = useState(rated ? 'efficiency' : page.sortType)
  const [ascending, setAscending] = useState(!rated && page.ascending)
  const counts = useMemo(
    () => new Set<SubstatKey>(rated ? useful : effFilter),
    [rated, useful, effFilter]
  )

  const allArts = useDataManagerValues(database.arts)
  const slotArts = useMemo(
    () => allArts.filter((art) => art.slotKey === slotKey),
    [allArts, slotKey]
  )
  const wantedFilter = useDeferredValue(filterOption)
  const artifactIds = useMemo(() => {
    const ids = slotArts
      .filter(filterFunction(wantedFilter, artifactFilterConfigs()))
      .sort(
        sortFunction(
          artifactSortMap[sortType] ?? [],
          ascending,
          artifactSortConfigs(counts)
        )
      )
      .map((art) => art.id)
      .filter((id) => id !== artId)
    // the present one first, whatever the filters
    return database.arts.get(artId) ? [artId, ...ids] : ids
  }, [
    slotArts,
    wantedFilter,
    sortType,
    ascending,
    counts,
    artId,
    database.arts,
  ])
  const setTotals = useMemo(() => {
    const shown = new Set(artifactIds)
    return catTotal(allArtifactSetKeys, (ct) =>
      slotArts.forEach(({ id, setKey }) => {
        ct[setKey].total++
        if (shown.has(id)) ct[setKey].current++
      })
    )
  }, [slotArts, artifactIds])

  const [swapArtId, setSwapArtId] = useState<string | ArtifactSlotKey>('')
  const clickHandler = useCallback(() => {
    if (
      !swapArtId ||
      allArtifactSlotKeys.includes(swapArtId as ArtifactSlotKey)
    ) {
      onChangeId(null)
    } else onChangeId(swapArtId)
    setSwapArtId('')
    onClose()
  }, [onChangeId, onClose, swapArtId])

  // Artifacts added with the editor opened from this slot are meant for this character: once the
  // editor closes, go straight to the equip confirmation of the last one added.
  const createdArtIdRef = useRef('')
  useEffect(() => {
    if (!showEditor) return
    createdArtIdRef.current = ''
    return database.arts.followAny((key, reason) => {
      if (reason === 'new') createdArtIdRef.current = key
    })
  }, [database, showEditor])
  const onHideEditorOfferEquip = useCallback(() => {
    onHideEditor()
    const createdId = createdArtIdRef.current
    createdArtIdRef.current = ''
    if (createdId && database.arts.get(createdId)?.slotKey === slotKey)
      setSwapArtId(createdId)
  }, [database, onHideEditor, slotKey])

  const card = useCallback(
    (id: string) => (
      <SwapChoice current={id === artId} teammate={teammates.get(id)}>
        <ArtifactCard
          artifactId={id}
          effFilter={counts}
          onClick={id === artId ? undefined : () => setSwapArtId(id)}
          tag={id === artId && <NowTag />}
        />
      </SwapChoice>
    ),
    [artId, teammates, counts]
  )
  const filtersOn = artifactFiltersOn(filterOption, noFilter)
  const reset = () => setFilterOption(noFilter)

  return (
    <SwapDialog
      open={show}
      onClose={onClose}
      icon={imgAssets.slot[slotKey]}
      title={t('tabEquip.swapArt')}
      actions={
        <>
          {artId && (
            <Button
              variant="outlined"
              color="inherit"
              size="small"
              startIcon={<RemoveCircleOutlineIcon />}
              onClick={() => setSwapArtId(slotKey)}
            >
              {t('artifact:button.unequipArtifact')}
            </Button>
          )}
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            startIcon={<AddIcon />}
            onClick={onShowEditor}
          >
            {t('artifact:addNew')}
          </Button>
        </>
      }
    >
      <Suspense fallback={false}>
        <ArtifactEditor
          artifactIdToEdit={showEditor ? 'new' : ''}
          cancelEdit={onHideEditorOfferEquip}
          allowUpload
          allowEmpty
          fixedSlotKey={slotKey}
        />
        <CompareBuildWrapper
          artIdOrSlot={swapArtId}
          onHide={() => setSwapArtId('')}
          onEquip={clickHandler}
        />
      </Suspense>
      <ListToolbar
        shown={artifactIds.length}
        total={slotArts.length}
        onReset={filtersOn.any ? reset : undefined}
        filters={{
          title: t('artifact:filters.title'),
          active: filtersOn.panel,
          storageKey: 'artifactSwap_moreFilters',
          children: (
            <Suspense fallback={<Skeleton variant="rounded" height={220} />}>
              <ArtifactFilterDisplay
                inToolbar
                disableSlotFilter
                filterOption={filterOption}
                filterOptionDispatch={setFilter}
                filteredIds={artifactIds}
              />
            </Suspense>
          ),
        }}
        end={
          <SortByButton
            sortKeys={[...artifactSortKeys]}
            value={sortType}
            onChange={setSortType}
            ascending={ascending}
            onChangeAsc={setAscending}
          />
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
      </ListToolbar>
      {!artifactIds.length && (
        <NoMatches
          title={t('artifact:empty.noMatches', 'No matching artifacts')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={artifactIds}
        minWidth={GEAR_CARD_WIDTH}
        rowHeight={ARTIFACT_CARD_HEIGHT}
      >
        {card}
      </VirtualGrid>
    </SwapDialog>
  )
}
