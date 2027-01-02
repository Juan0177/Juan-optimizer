import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import {
  arrowKey,
  CardThemed,
  ModalWrapper,
  takesFocus,
} from '@genshin-optimizer/common/ui'
import { filterFunction, sortFunction } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardReturnIcon from '@mui/icons-material/KeyboardReturn'
import SearchIcon from '@mui/icons-material/Search'
import SearchOffIcon from '@mui/icons-material/SearchOff'
import SortIcon from '@mui/icons-material/Sort'
import TuneIcon from '@mui/icons-material/Tune'
import {
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material'
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { DataContext, type dataContextObj } from '../../context'
import {
  commandSearchInputProps,
  normalizeCommandSearch,
} from '../../util/commandPaletteSearch'
import type { TeamSlot } from '../../util/newTeam'
import { CharacterPickerCard, pickerName } from './CharacterPickerCard'
import {
  CharacterPickerFilters,
  emptyFilters,
  type PickerFilters,
} from './CharacterPickerFilters'
import { CharacterPickerTeam } from './CharacterPickerTeam'
import {
  characterFilterConfigs,
  characterSortConfigs,
  characterSortMap,
} from './CharacterSort'
import { useCharacterNameSearchFieldsCache } from './characterNameSearchFields'
import { nations, pickerNation } from './characterNation'
import { characterRelease, compareRelease } from './characterRelease'
import {
  isSelectableCharacter,
  type SelectableCharacterKey,
  selectableCharacterKeys,
} from './selectableCharacters'
import {
  type PickerSort,
  sortOptions,
  useCharacterPickerSettings,
} from './useCharacterPickerSettings'

type SelectionProps = {
  show: boolean
  onHide: () => void
  newFirst?: boolean
}

type SingleProps = SelectionProps & {
  onSelect: (cKey: CharacterKey) => void
  selectedIndex?: number
  loadoutData?: (LoadoutDatum | undefined)[]
  /** A draft team's slots take precedence over saved loadouts. */
  teamKeys?: readonly TeamSlot[]
}

type MultiProps = SelectionProps & {
  /** Only by its Done button: closed any other way, nothing is chosen */
  onSelect: (cKeys: TeamSlot[]) => void
  loadoutData?: (LoadoutDatum | undefined)[]
  /** For a team that is only made then, who is in it already: someone has to be */
  newTeam?: readonly TeamSlot[]
}

// Each opening starts with a fresh search and team draft.
export function CharacterSingleSelectionModal(props: SingleProps) {
  return props.show ? <CharacterPicker {...props} multi={false} /> : null
}

export function CharacterMultiSelectionModal(props: MultiProps) {
  return props.show ? <CharacterPicker {...props} multi /> : null
}

type PickerProps =
  | (SingleProps & { multi: false })
  | (MultiProps & { multi: true })

// Equipment previews should always use the character's own build.
const noTeam = {} as dataContextObj

function toggleMember(team: TeamSlot[], key: CharacterKey) {
  const index = team.includes(key) ? team.indexOf(key) : team.indexOf('')
  if (index === -1) return team
  return team.map((slot, i) => (i === index ? (slot ? '' : key) : slot))
}

function CharacterPicker(props: PickerProps) {
  const { multi, newFirst, loadoutData, onSelect, onHide } = props
  const database = useDatabase()
  const { gender } = useDBMeta()
  const compact = useMediaQuery('(max-width: 599px)')
  const { t } = useTranslation([
    'page_character',
    'charNames_gen',
    'sheet_gen',
    'page_weapon',
    'ui',
  ])
  const title = newFirst
    ? t('header.add')
    : multi
      ? t(compact ? 'picker.pickTeam' : 'picker.selectTeam')
      : t('selectCharacter')
  const draft = props.multi ? props.newTeam : props.teamKeys
  const [team, setTeam] = useState<TeamSlot[]>(() =>
    draft
      ? [...draft]
      : (loadoutData?.map(
          (slot) => database.teamChars.get(slot?.teamCharId)?.key ?? ''
        ) ?? [])
  )
  const full = multi && !team.includes('')
  const [search, setSearch] = useState('')
  const characters = useDataManagerValues(database.chars)
  const {
    filters,
    expanded,
    sort: preferredSort,
    updateSettings,
  } = useCharacterPickerSettings(newFirst ? 'add' : 'team')
  const sort =
    preferredSort ??
    (multi ? 'newest' : newFirst || !characters.length ? 'az' : 'highLevel')
  const byRelease = sortOptions[sort].key === 'release'
  // Keep the grid stable during team assembly and preserve release chronology.
  const pinned = multi || byRelease ? [] : team.filter(isSelectableCharacter)
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!takesFocus()) return
    const id = requestAnimationFrame(() => input.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])

  const meta = useDataManagerValues(database.charMeta)
  const searchFields = useCharacterNameSearchFieldsCache(gender)
  const sorted = useMemo(() => {
    const { key, ascending } = sortOptions[sort]
    const configs = characterSortConfigs(database)
    const name = (ck: CharacterKey) => pickerName(String(configs.name(ck)))
    if (key === 'release')
      return [...selectableCharacterKeys].sort(
        (a, b) =>
          compareRelease(a, b, ascending) || name(a).localeCompare(name(b))
      )
    const compare = sortFunction(
      characterSortMap[key] ?? [],
      ascending,
      { ...configs, name },
      ['favorite']
    )
    return [...selectableCharacterKeys].sort(compare)
  }, [sort, database, characters, meta, searchFields])

  const { element, weaponType, rarity, favorites, nation } = filters
  const matches = filterFunction(
    {
      ...(element.length && { element }),
      ...(weaponType.length && { weaponType }),
      ...(rarity && { rarity: [rarity] }),
      name: search,
    },
    characterFilterConfigs(database, searchFields)
  )
  const keys = [
    ...pinned,
    ...sorted.filter((key) => !pinned.includes(key)),
  ].filter(
    (key) =>
      (!nation || pickerNation(key) === nation) &&
      matches(key) &&
      (!favorites || database.charMeta.get(key).favorite)
  )
  // Prioritize name prefixes unless the user chose to browse by release version.
  const query = normalizeCommandSearch(search)
  if (query && searchFields && !(preferredSort && byRelease)) {
    const prefixes = new Set(
      keys.filter((key) =>
        searchFields
          .get(key)
          ?.names.some(
            (name) => name.startsWith(query) || name.includes(` ${query}`)
          )
      )
    )
    keys.sort((a, b) => Number(prefixes.has(b)) - Number(prefixes.has(a)))
  }
  const available = newFirst
    ? keys.filter((key) => !database.chars.get(key))
    : keys
  const added = newFirst ? keys.filter((key) => database.chars.get(key)) : []
  const count = keys.length
  const singleResult =
    count === 1 && query && (!full || team.includes(keys[0]))
      ? keys[0]
      : undefined
  const moreFilters = !!(weaponType.length || rarity || favorites)

  const resetPosition = () => {
    if (results.current) results.current.scrollTop = 0
  }
  const setFilters = (filters: PickerFilters) => {
    updateSettings({ filters })
    resetPosition()
  }
  const clearSearch = () => {
    setSearch('')
    resetPosition()
    input.current?.focus()
  }

  const select = useCallback(
    (key: CharacterKey) => {
      if (!multi) {
        onHide()
        onSelect(key)
        return
      }
      setTeam((prev) => toggleMember(prev, key))
      // After a name pick the next query can be typed immediately.
      if (input.current?.value) {
        setSearch('')
        if (results.current) results.current.scrollTop = 0
      }
      if (takesFocus()) input.current?.focus()
    },
    [multi, onHide, onSelect]
  )

  const done = () => {
    if (multi) onSelect(team)
    onHide()
  }

  const renderCard = (key: SelectableCharacterKey) => (
    <CharacterPickerCard
      key={key}
      characterKey={key}
      version={byRelease ? characterRelease[key] : null}
      gender={gender}
      multi={multi}
      full={full}
      slot={team.indexOf(key)}
      current={
        !multi &&
        props.selectedIndex !== undefined &&
        team[props.selectedIndex] === key
      }
      onSelect={select}
    />
  )

  const onSearchKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && search) {
      // (the next one closes the picker)
      event.stopPropagation()
      clearSearch()
    }
    if (event.key === 'Enter' && singleResult) {
      event.preventDefault()
      select(singleResult)
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      results.current
        ?.querySelector<HTMLButtonElement>('[data-character]')
        ?.focus()
    }
  }

  return (
    <ModalWrapper
      open
      aria-label={title}
      // (a click beside it doesn't close it: the team being picked would be lost)
      onClose={(_, reason) => reason !== 'backdropClick' && onHide()}
      containerProps={{
        maxWidth: false,
        sx: {
          maxWidth: 1400,
          height: '100vh',
          '@supports (height: 100dvh)': { height: '100dvh' },
          p: { xs: 0, sm: 1.5, md: 2 },
        },
      }}
    >
      <CardThemed
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          maxHeight: { sm: 1040 },
          borderRadius: { xs: 0, sm: '16px' },
          boxShadow: '0 24px 80px rgba(0,0,0,.45)',
        }}
      >
        <Box
          sx={{
            px: { xs: 1.5, sm: 2 },
            pt: { xs: 0.75, sm: 1.5 },
            pb: { xs: 0.5, sm: 1 },
          }}
        >
          <Box
            sx={{
              display: 'grid',
              alignItems: 'center',
              gap: { xs: 0.5, sm: 1.25 },
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr) auto auto auto',
                md: 'auto minmax(0, 1fr) auto auto auto',
              },
              gridTemplateAreas: {
                xs: '"title nation sort close" "search search search search"',
                md: '"title search nation sort close"',
              },
              mb: { xs: 0.25, sm: 0.75 },
            }}
          >
            <Box
              sx={{
                gridArea: 'title',
                display: 'flex',
                alignItems: 'baseline',
                gap: 1,
                mr: { md: 2 },
              }}
            >
              <Typography
                component="h2"
                sx={{
                  fontSize: { xs: 17, sm: 21 },
                  fontWeight: 650,
                  letterSpacing: '-.02em',
                }}
              >
                {title}
              </Typography>
              <Typography
                component="span"
                role="status"
                aria-label={t('picker.count', { count })}
                sx={{
                  fontSize: 14,
                  minWidth: '3ch',
                  color: 'text.secondary',
                  '@media(max-width: 419px)': { display: 'none' },
                }}
              >
                {count}
              </Typography>
            </Box>
            <Box
              sx={{
                gridArea: 'search',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <TextField
                fullWidth
                inputRef={input}
                placeholder={
                  compact ? t('picker.shortSearch') : t('picker.search')
                }
                size="small"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  resetPosition()
                }}
                onKeyDown={onSearchKey}
                inputProps={{
                  ...commandSearchInputProps,
                  autoComplete: 'off',
                  'aria-label': t('picker.search'),
                  enterKeyHint: 'search',
                }}
                InputProps={{
                  sx: {
                    bgcolor: giTokens.panelDark,
                    height: 40,
                    '& input::placeholder': {
                      opacity: 1,
                      color: 'text.secondary',
                      fontSize: { xs: 14, sm: 15 },
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                      borderColor: giTokens.parchmentMuted,
                      borderWidth: 1,
                    },
                  },
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                  endAdornment: search && (
                    <InputAdornment position="end">
                      {singleResult && (
                        <KeyboardReturnIcon
                          sx={{
                            display: { xs: 'none', sm: 'block' },
                            mr: 1,
                            fontSize: 17,
                          }}
                        />
                      )}
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label={t('picker.clearSearch')}
                        onClick={clearSearch}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
              <IconButton
                sx={{ display: { sm: 'none' } }}
                aria-label={t('page_weapon:filters.title')}
                aria-expanded={expanded}
                onClick={() => updateSettings({ expanded: !expanded })}
              >
                <Badge variant="dot" color="primary" invisible={!moreFilters}>
                  <TuneIcon />
                </Badge>
              </IconButton>
            </Box>
            <Select
              size="small"
              displayEmpty
              value={nation}
              inputProps={{ 'aria-label': t('picker.nation') }}
              sx={{
                gridArea: 'nation',
                fontSize: { xs: 13, sm: 14 },
                height: { xs: 34, md: 40 },
                minWidth: { sm: 132 },
                maxWidth: { xs: 112, sm: 'none' },
                bgcolor: nation ? giTokens.panelHover : undefined,
                '& .MuiSelect-select': { py: 0, pl: { xs: 1, sm: 1.5 } },
                '& .MuiOutlinedInput-notchedOutline': nation
                  ? { borderColor: giTokens.parchmentMuted }
                  : {},
              }}
              renderValue={(v) =>
                v
                  ? t(`picker.nations.${v}`)
                  : t(compact ? 'picker.nation' : 'picker.allNations')
              }
              onChange={(event) => {
                setFilters({
                  ...filters,
                  nation: event.target.value as PickerFilters['nation'],
                })
              }}
            >
              <MenuItem value="">{t('picker.allNations')}</MenuItem>
              {nations.map((key) => (
                <MenuItem key={key} value={key}>
                  {t(`picker.nations.${key}`)}
                </MenuItem>
              ))}
            </Select>
            <Select
              size="small"
              value={sort}
              renderValue={
                compact
                  ? () => <SortIcon sx={{ display: 'block', fontSize: 19 }} />
                  : byRelease
                    ? () => `${t('picker.release')} ${sortOptions[sort].suffix}`
                    : undefined
              }
              inputProps={{ 'aria-label': t('ui:sortBy') }}
              sx={{
                gridArea: 'sort',
                fontSize: { xs: 13, sm: 14 },
                height: { xs: 34, md: 40 },
                ...(compact && {
                  width: 36,
                  '& .MuiSelect-icon, & fieldset': { display: 'none' },
                  '&& .MuiSelect-select': {
                    p: 0,
                    display: 'grid',
                    placeItems: 'center',
                    height: 34,
                  },
                }),
                '& .MuiSelect-select': { py: 0 },
              }}
              onChange={(event) => {
                updateSettings({ sort: event.target.value as PickerSort })
                resetPosition()
              }}
            >
              {Object.entries(sortOptions).map(
                ([id, { key, suffix, ascending }]) =>
                  key === 'level' &&
                  !characters.length &&
                  sort !== id ? null : (
                    <MenuItem key={id} value={id}>
                      {key === 'release'
                        ? `${t('picker.release')} · ${t(ascending ? 'picker.oldest' : 'picker.newest')}`
                        : `${t(`ui:sortMap.${key}`)} ${suffix}`}
                    </MenuItem>
                  )
              )}
            </Select>
            <IconButton
              sx={{ gridArea: 'close' }}
              onClick={onHide}
              aria-label={t('ui:close')}
            >
              <CloseIcon />
            </IconButton>
          </Box>
          <CharacterPickerFilters
            value={filters}
            expanded={expanded}
            onChange={setFilters}
          />
        </Box>
        <Divider />
        <Box
          ref={results}
          onKeyDown={(event) => navigateCards(event, input.current)}
          sx={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            flex: 1,
            p: { xs: 1, sm: 1.75 },
            '--portrait': { xs: 'min(13vw, 52px)', sm: '52px' },
            '@supports (height: 100dvh)': {
              '--portrait': { sm: 'clamp(46px, 6dvh, 56px)' },
            },
            // Touch users can manage favorites alongside the expanded filters.
            '@media (hover: none)': {
              '& .favorite[aria-pressed="false"]': {
                opacity: { xs: expanded ? 1 : 0, sm: 1 },
                pointerEvents: { xs: expanded ? 'auto' : 'none', sm: 'auto' },
              },
            },
            bgcolor: giTokens.panelDark,
            display: 'grid',
            alignContent: 'start',
            columnGap: 0.5,
            rowGap: 1,
            gridTemplateColumns: {
              xs: 'repeat(auto-fill, minmax(62px, 1fr))',
              sm: 'repeat(auto-fill, minmax(61px, 1fr))',
            },
          }}
        >
          <DataContext.Provider value={noTeam}>
            {available.map(renderCard)}
            {!!added.length && (
              <Typography
                component="h3"
                variant="subtitle2"
                color="text.secondary"
                sx={{ gridColumn: '1 / -1', mt: available.length ? 1.5 : 0 }}
              >
                {t('picker.added')} · {added.length}
              </Typography>
            )}
            {added.map(renderCard)}
          </DataContext.Provider>
          {!count && (
            <Box
              sx={{
                gridColumn: '1 / -1',
                textAlign: 'center',
                py: 'min(10vh, 80px)',
              }}
            >
              <SearchOffIcon sx={{ fontSize: 36, color: 'text.secondary' }} />
              <Typography sx={{ fontWeight: 600, mb: 1.5 }}>
                {t('picker.noResults')}
              </Typography>
              <Button
                variant="outlined"
                color="inherit"
                onClick={() => {
                  setFilters(emptyFilters)
                  clearSearch()
                }}
              >
                {t('picker.reset')}
              </Button>
            </Box>
          )}
        </Box>
        {multi && (
          <CharacterPickerTeam
            team={team}
            gender={gender}
            onRemove={(key) => setTeam((prev) => toggleMember(prev, key))}
            onDone={done}
            needsMember={!!props.newTeam}
          />
        )}
      </CardThemed>
    </ModalWrapper>
  )
}

function navigateCards(
  event: KeyboardEvent<HTMLDivElement>,
  input: HTMLInputElement | null
) {
  if (
    !(event.target instanceof HTMLButtonElement) ||
    !event.target.hasAttribute('data-character') ||
    !event.key.startsWith('Arrow')
  )
    return
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-character]')
  )
  const index = buttons.indexOf(event.target)
  const columns = getComputedStyle(
    event.currentTarget
  ).gridTemplateColumns.split(' ').length
  const delta = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
  }[arrowKey(event)]
  if (!delta) return
  event.preventDefault()
  if (event.key === 'ArrowUp' && index < columns) {
    input?.focus()
    return
  }
  buttons[index + delta]?.focus()
}
