import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  InfoTooltipInline,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import { filterFunction } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { ArtifactSlotKey, MainStatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allMainStatKeys,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { FilterOption } from '@genshin-optimizer/gi/schema'
import { initialFilterOption } from '@genshin-optimizer/gi/schema'
import { SlotIcon } from '@genshin-optimizer/gi/svgicons'
import {
  ArtifactCardNano,
  ArtifactFilterDisplay,
  ArtifactSetAutocomplete,
  ExcludeIcon,
  showUndoToast,
  statName,
} from '@genshin-optimizer/gi/ui'
import { useCounted } from '@genshin-optimizer/gi/usage'
import { artifactFilterConfigs } from '@genshin-optimizer/gi/util'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { excludeArts, restoreExcludedArts } from './excludedArts'
import {
  DialogHead,
  floatSx,
  OptionTile,
  stackedBackdrop,
  TileAction,
  TileLines,
  TileNote,
  tileSx,
} from './OptionTile'
import { EmptyLine, numSx, Pill, quickSx, Segmented, type } from './ui'
import type { TeamOptUpdate } from './useTeamOpt'

/**
 * The artifacts this team's optimization leaves out, as one list: the ones excluded here (from a
 * result) and the ones excluded in a member's own Optimize tab. A tile with their count opens it;
 * each can be put back.
 */
export function ExcludedArtsTile({
  members,
  teamOpt,
  setTeamOpt,
  disabled,
}: {
  members: TeamOptMember[]
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const [show, onOpen, onClose] = useBoolState(false)
  const excluded = useMemo(() => {
    const ids = [...teamOpt.excludedArts]
    // (the members' own lists count unless the team was set to use them)
    if (!teamOpt.useExcludedArts)
      for (const m of members)
        ids.push(
          ...(database.optConfigs.get(m.teamChar.optConfigId)?.artExclusion ??
            [])
        )
    // (artifacts that no longer exist are not shown)
    return [...new Set(ids)].filter((id) => database.arts.get(id))
  }, [database, members, teamOpt.excludedArts, teamOpt.useExcludedArts])

  const off = !!teamOpt.excludedArtsOff
  const setExcludedArts = (excludedArts: string[]) =>
    setTeamOpt((o) => {
      o.excludedArts = excludedArts
    })
  const exclude = (ids: string[]) => {
    setTeamOpt((o) => excludeArts(o, ids))
    return () => setTeamOpt((o) => restoreExcludedArts(o, teamOpt))
  }

  /** Put it back: off the team's list and the members' lists */
  const putBack = (ids: string[]) => {
    const before = teamOpt.excludedArts
    const back = new Set(ids)
    setExcludedArts(before.filter((id) => !back.has(id)))
    const lists: [id: string, artExclusion: string[]][] = []
    for (const m of members) {
      const id = m.teamChar.optConfigId
      const list = database.optConfigs.get(id)?.artExclusion
      if (!list?.some((x) => back.has(x))) continue
      lists.push([id, list])
      database.optConfigs.set(id, {
        artExclusion: list.filter((x) => !back.has(x)),
      })
    }
    return () => {
      setExcludedArts(before)
      for (const [id, artExclusion] of lists)
        database.optConfigs.set(id, { artExclusion })
    }
  }

  const title = t('teamOpt.pool.excluded', 'Excluded artifacts')
  const count = t('teamOpt.pool.excludedCount', {
    defaultValue_one: '{{count}} artifact',
    defaultValue_other: '{{count}} artifacts',
    count: excluded.length,
  })
  return (
    <>
      {excluded.length ? (
        <OptionTile
          label={title}
          checked={!off}
          disabled={disabled}
          onChange={() =>
            setTeamOpt((o) => {
              if (off) delete o.excludedArtsOff
              else o.excludedArtsOff = true
            })
          }
          action={
            <TileAction
              tone="warning"
              disabled={disabled}
              aria-label={t('teamOpt.pool.excludedEdit', {
                defaultValue: 'Edit excluded artifacts: {{count}}',
                count: excluded.length,
              })}
              onClick={(e) => {
                // (not the tile's toggle)
                e.preventDefault()
                onOpen()
              }}
            >
              {count}
            </TileAction>
          }
          offNote={count}
        />
      ) : (
        <ButtonBase
          onClick={onOpen}
          disabled={disabled}
          aria-haspopup="dialog"
          sx={[tileSx, { opacity: disabled ? 0.55 : 1 }]}
        >
          {/* what a click does reads as a button */}
          <TileLines
            title={title}
            end={
              <TileAction as="span">
                {t('teamOpt.pool.edit', 'Edit')}
              </TileAction>
            }
          >
            <TileNote>{t('teamOpt.pool.excludedNone', 'None')}</TileNote>
          </TileLines>
        </ButtonBase>
      )}

      <ExcludedArtsDialog
        open={show}
        onClose={onClose}
        excluded={excluded}
        exclude={exclude}
        putBack={putBack}
        info={t(
          'teamOpt.pool.excludedHelp',
          'This team is never optimized with these. Find one below, or press ⊘ on an artifact in a result.'
        )}
        stacked
      />
    </>
  )
}

/** Changes the list of excluded artifacts, and returns what puts it back as it was */
type ChangeExcluded = (ids: string[]) => () => void

/** The artifacts a search leaves out: the list, and finding more of them */
export function ExcludedArtsDialog({
  open,
  onClose,
  info,
  stacked,
  ...lists
}: {
  open: boolean
  onClose: () => void
  excluded: string[]
  exclude: ChangeExcluded
  putBack: ChangeExcluded
  info: string
  /** Over another dialog */
  stacked?: boolean
}) {
  const { t } = useTranslation('page_team')
  useCounted('exclude-artifacts', open)
  const titleId = useId()
  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      containerProps={{ maxWidth: 'lg' }}
      slotProps={stacked ? stackedBackdrop : undefined}
      aria-labelledby={titleId}
    >
      <CardThemed sx={stacked ? floatSx : undefined}>
        <DialogHead
          title={
            <span id={titleId}>
              {t('teamOpt.pool.excludedTitle', 'Excluded artifacts')}
            </span>
          }
          info={info}
          onClose={onClose}
        />
        {open && <ExcludedBody {...lists} />}
      </CardThemed>
    </ModalWrapper>
  )
}

/**
 * The dialog's two views: the excluded artifacts (each can be put back), and finding more (a click
 * excludes one or puts it back). Opens on the list when there is one, else on finding.
 */
function ExcludedBody({
  excluded,
  putBack,
  exclude,
}: {
  excluded: string[]
  putBack: ChangeExcluded
  exclude: ChangeExcluded
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const putBackMany = (ids: string[]) =>
    showUndoToast({
      undo: putBack(ids),
      message: t('teamOpt.pool.usedAgain', {
        defaultValue_one: '{{count}} artifact used again',
        defaultValue_other: '{{count}} artifacts used again',
        count: ids.length,
      }),
    })
  const excludeMany = (ids: string[]) =>
    showUndoToast({
      undo: exclude(ids),
      message: t('teamOpt.pool.nowExcluded', {
        defaultValue_one: '{{count}} artifact excluded',
        defaultValue_other: '{{count}} artifacts excluded',
        count: ids.length,
      }),
    })
  const [view, setView] = useState<'excluded' | 'find'>(() =>
    excluded.length ? 'excluded' : 'find'
  )
  return (
    <Box
      sx={{
        px: { xs: 1.5, sm: 2.5 },
        py: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        // (the title bar stays; the cards scroll)
        maxHeight: { xs: 'calc(100dvh - 90px)', sm: 'calc(100dvh - 140px)' },
        overflowY: 'auto',
        '& > *': { flexShrink: 0 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Segmented
          aria-label={t('teamOpt.pool.excludedTitle', 'Excluded artifacts')}
          value={view}
          onChange={setView}
          options={[
            {
              value: 'excluded',
              label: (
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.75,
                  }}
                >
                  {t('teamOpt.pool.excludedView', 'Excluded')}
                  <Box
                    component="span"
                    sx={(theme) => ({
                      minWidth: 20,
                      px: 0.5,
                      borderRadius: 1,
                      fontSize: 12,
                      lineHeight: 1.6,
                      textAlign: 'center',
                      ...numSx,
                      color: excluded.length
                        ? 'warning.main'
                        : 'text.secondary',
                      bgcolor: alpha(
                        excluded.length
                          ? theme.palette.warning.main
                          : theme.palette.text.primary,
                        0.12
                      ),
                    })}
                  >
                    {excluded.length}
                  </Box>
                </Box>
              ),
            },
            {
              value: 'find',
              label: t('teamOpt.pool.findView', 'Find artifacts'),
            },
          ]}
        />
        {view === 'excluded' && excluded.length > 1 && (
          <Button
            size="small"
            color="inherit"
            variant="outlined"
            onClick={() => putBackMany(excluded)}
            sx={{ ml: 'auto', minHeight: 30, py: 0, color: 'text.secondary' }}
          >
            {t('teamOpt.pool.excludedClear', 'Use all again')}
          </Button>
        )}
      </Box>
      {view === 'excluded' &&
        (excluded.length ? (
          <Box sx={cardGridSx}>
            {excluded.map((id) => (
              <Box
                key={id}
                sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
              >
                <ArtifactCardNano
                  artifactId={id}
                  slotKey={database.arts.get(id)!.slotKey}
                  showLocation
                />
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => putBack([id])}
                  sx={{
                    color: 'text.secondary',
                    '&:hover': { color: 'text.primary' },
                  }}
                >
                  {t('teamOpt.result.include', 'Use it again')}
                </Button>
              </Box>
            ))}
          </Box>
        ) : (
          <EmptyLine
            sx={{ minHeight: 56 }}
            action={
              <Button
                size="small"
                color="inherit"
                variant="outlined"
                onClick={() => setView('find')}
                sx={{ ml: 1, minHeight: 28, py: 0 }}
              >
                {t('teamOpt.pool.findView', 'Find artifacts')}
              </Button>
            }
          >
            {t('teamOpt.pool.excludedEmpty', 'Nothing is excluded yet.')}
          </EmptyLine>
        ))}
      {view === 'find' && (
        <FindToExclude
          excluded={excluded}
          exclude={exclude}
          putBack={putBack}
          excludeMany={excludeMany}
          putBackMany={putBackMany}
        />
      )}
    </Box>
  )
}

/** Text for screen readers only */
const srOnly = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const
const slotNames: Record<ArtifactSlotKey, string> = {
  flower: 'Flower',
  plume: 'Plume',
  sands: 'Sands',
  goblet: 'Goblet',
  circlet: 'Circlet',
}

/** The artifact cards' grid */
const cardGridSx = {
  display: 'grid',
  gap: 1,
  // (two side by side on phones)
  gridTemplateColumns: {
    xs: 'repeat(2, minmax(0, 1fr))',
    sm: 'repeat(auto-fill, minmax(175px, 1fr))',
  },
} as const

const PAGE = 40

/** The filters the short row shows, one of each */
const shortFilter = ({
  artSetKeys,
  slotKeys,
  mainStatKeys,
}: FilterOption): FilterOption => ({
  ...initialFilterOption(),
  ...(artSetKeys.length === 1 && { artSetKeys }),
  ...(slotKeys.length === 1 && { slotKeys }),
  ...(mainStatKeys.length === 1 && { mainStatKeys }),
})
const only = <T,>(keys: readonly T[]) => (keys.length === 1 ? keys[0] : '')

/**
 * Finding artifacts to exclude: a few filters (set, slot, main stat), or all the site has, and
 * small cards. A click excludes one (or puts it back); once filtered, all found can go at once.
 */
function FindToExclude({
  excluded,
  exclude,
  putBack,
  excludeMany,
  putBackMany,
}: {
  excluded: string[]
  exclude: ChangeExcluded
  putBack: ChangeExcluded
  excludeMany: (ids: string[]) => void
  putBackMany: (ids: string[]) => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const arts = useDataManagerValues(database.arts)
  const [filter, setFilter] = useState(initialFilterOption)
  const [allFilters, setAllFilters] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const change = (next: Partial<FilterOption>) => {
    setFilter((f) => ({ ...f, ...next }))
    setShown(PAGE)
  }
  const excludedSet = useMemo(() => new Set(excluded), [excluded])
  const found = useMemo(
    () =>
      arts
        .filter(
          filterFunction(
            filter,
            artifactFilterConfigs({ excludedIds: excluded })
          )
        )
        .sort((a, b) => b.level - a.level || b.rarity - a.rarity),
    [arts, filter, excluded]
  )
  const used = found.filter((a) => !excludedSet.has(a.id))
  const setKey = only(filter.artSetKeys)
  const slotKey = only(filter.slotKeys)
  const mainStat = only(filter.mainStatKeys)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {allFilters && (
        <ArtifactFilterDisplay
          filterOption={filter}
          filterOptionDispatch={change}
          filteredIds={found.map((a) => a.id)}
          enableExclusionFilter
          excludedIds={excluded}
        />
      )}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          alignItems: 'center',
        }}
      >
        {!allFilters && (
          <>
            <ArtifactSetAutocomplete
              size="small"
              artSetKey={setKey}
              setArtSetKey={(k) => change({ artSetKeys: k ? [k] : [] })}
              sx={{ minWidth: 220, flex: '1 1 220px', maxWidth: { sm: 340 } }}
            />
            <Segmented
              aria-label={t('teamOpt.pool.slot', 'Slot')}
              value={slotKey}
              onChange={(v) =>
                change({ slotKeys: v ? [v] : [...allArtifactSlotKeys] })
              }
              options={[
                { value: '' as const, label: t('teamOpt.pool.anySlot', 'All') },
                ...allArtifactSlotKeys.map((k) => ({
                  value: k,
                  label: (
                    <>
                      <SlotIcon
                        slotKey={k}
                        iconProps={{ sx: { fontSize: 18 } }}
                      />
                      <Box component="span" sx={srOnly}>
                        {t(`teamOpt.slot.${k}`, slotNames[k])}
                      </Box>
                    </>
                  ),
                })),
              ]}
            />
            <TextField
              select
              size="small"
              label={t('teamOpt.pool.mainStat', 'Main stat')}
              value={mainStat}
              onChange={(e) => {
                const key = e.target.value as MainStatKey | ''
                change({ mainStatKeys: key ? [key] : [] })
              }}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="">{t('teamOpt.pool.anyMain', 'Any')}</MenuItem>
              {allMainStatKeys.map((k) => (
                <MenuItem key={k} value={k}>
                  {statName(k)}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
        <Pill
          selected={allFilters}
          onClick={() => {
            if (allFilters) change(shortFilter(filter))
            setAllFilters(!allFilters)
          }}
        >
          {t('teamOpt.pool.allFilters', 'All filters')}
        </Pill>
        <Typography
          sx={{
            ...type.label,
            ...numSx,
            ml: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          {t('teamOpt.pool.found', {
            defaultValue: '{{count}} artifacts',
            count: found.length,
          })}
          <InfoTooltipInline
            title={t(
              'teamOpt.pool.findHelp',
              'Click an artifact to exclude it; click it again to use it again.'
            )}
          />
        </Typography>
        {/* (only of a filtered list: never the whole inventory by one click) */}
        {!!found.length && found.length < arts.length && (
          <Button
            size="small"
            color="inherit"
            variant="outlined"
            startIcon={used.length ? <ExcludeIcon /> : undefined}
            onClick={() =>
              used.length
                ? excludeMany(used.map((a) => a.id))
                : putBackMany(found.map((a) => a.id))
            }
            sx={{ minHeight: 30, py: 0, ...numSx }}
          >
            {used.length
              ? t('teamOpt.pool.excludeFound', {
                  defaultValue: 'Exclude these {{count}}',
                  count: used.length,
                })
              : t('teamOpt.pool.useFound', {
                  defaultValue: 'Use these {{count}} again',
                  count: found.length,
                })}
          </Button>
        )}
      </Box>
      <Box sx={cardGridSx}>
        {found.slice(0, shown).map((a) => {
          const off = excludedSet.has(a.id)
          return (
            <Box
              key={a.id}
              sx={(theme) => ({
                position: 'relative',
                borderRadius: '12px',
                // (a ring over the card, inside its edge)
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '12px',
                  pointerEvents: 'none',
                  boxShadow: off
                    ? `inset 0 0 0 2px ${theme.palette.warning.main}`
                    : 'none',
                  ...quickSx,
                },
              })}
            >
              <Box
                sx={{
                  opacity: off ? 0.4 : 1,
                  ...quickSx,
                  transition: 'opacity .12s',
                }}
              >
                <ArtifactCardNano
                  artifactId={a.id}
                  slotKey={a.slotKey}
                  showLocation
                  onClick={() => {
                    if (off) putBack([a.id])
                    else exclude([a.id])
                  }}
                />
              </Box>
              {off && (
                <Box
                  sx={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    display: 'flex',
                    p: 0.25,
                    borderRadius: '50%',
                    bgcolor: alpha('#000', 0.7),
                    pointerEvents: 'none',
                  }}
                >
                  <ExcludeIcon sx={{ fontSize: 18, color: 'warning.main' }} />
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
      {shown < found.length && (
        <Button
          color="inherit"
          variant="outlined"
          onClick={() => setShown((n) => n + PAGE)}
          sx={{ alignSelf: 'center', color: 'text.secondary', ...numSx }}
        >
          {t('teamOpt.pool.showMore', {
            defaultValue: 'Show more ({{count}} left)',
            count: found.length - shown,
          })}
        </Button>
      )}
    </Box>
  )
}
