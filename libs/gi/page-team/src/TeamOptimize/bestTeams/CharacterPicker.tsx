// juanlab: find the best teams, the characters to consider
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import {
  commandSearchInputProps,
  matchesCommandSearchAny,
  normalizeCommandSearch,
  splitCamelCaseForSearch,
} from '@genshin-optimizer/gi/ui'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import SearchIcon from '@mui/icons-material/Search'
import {
  Box,
  ButtonBase,
  InputAdornment,
  MenuItem,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material'
import type { KeyboardEvent } from 'react'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from '../MemberAvatar'
import { pressSx } from '../motion'
import {
  EmptyLine,
  hairline,
  insetSx,
  quickSx,
  selectedSx,
  tokens,
  useBatches,
} from '../ui'
import { nameParts } from './characterName'
import type { Pool } from './poolChoice'
import { canLock } from './poolChoice'
import { SourceChip } from './SourceChip'

export interface PickerCharacter {
  characterKey: CharacterKey
  name: string
  /** It joins with its real build; else it gets a TC build */
  built: boolean
}

const TILE = 48
/** The focus ring inside the control: the tile and the list would cut it off */
const insideFocusSx = {
  '&.Mui-focusVisible, &:focus-visible': {
    outline: `2px solid ${tokens.gold}`,
    outlineOffset: -2,
  },
} as const
const gridSx = {
  display: 'grid',
  gridTemplateColumns: {
    xs: 'repeat(2, minmax(0, 1fr))',
    sm: 'repeat(auto-fill, minmax(176px, 1fr))',
  },
  gap: 0.75,
  p: 0.75,
} as const

/** Skeleton until the characters are read (`characters` absent) */
export function CharacterPicker({
  characters,
  pool,
  onToggle,
  onLock,
}: {
  characters: readonly PickerCharacter[] | undefined
  pool: Pool
  onToggle: (key: CharacterKey) => void
  onLock: (key: CharacterKey) => void
}) {
  const { t } = useTranslation(['juanlab', 'sheet_gen'])
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<ElementKey | ''>('')
  const shown = useMemo(() => {
    const terms = normalizeCommandSearch(query).split(/\s+/).filter(Boolean)
    return (characters ?? []).filter(({ characterKey, name }) => {
      if (element && getCharEle(characterKey) !== element) return false
      const names = [name, characterKey, splitCamelCaseForSearch(characterKey)]
      return terms.every((term) =>
        matchesCommandSearchAny(names.map(normalizeCommandSearch), term)
      )
    })
  }, [characters, query, element])
  const count = useBatches(shown.length, 24, 12, `${query}|${element}`)

  // (tiles are redrawn only when their own state changes)
  const latest = useRef({ onToggle, onLock })
  latest.current = { onToggle, onLock }
  const toggle = useCallback(
    (key: CharacterKey) => latest.current.onToggle(key),
    []
  )
  const lock = useCallback(
    (key: CharacterKey) => latest.current.onLock(key),
    []
  )
  const on = useMemo(() => new Set(pool.companions), [pool])
  // one stop of the Tab key: the control last on, else the first shown
  const [last, setLast] = useState<{ key: string; lock: boolean }>()
  const stop = shown
    .slice(0, count)
    .some(({ characterKey }) => characterKey === last?.key)
    ? last
    : undefined
  const fieldSx = {
    '& .MuiInputBase-root': { height: 36, fontSize: 14 },
  } as const
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
      }}
    >
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField
          size="small"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('bestTeams.searchCharacters')}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
          inputProps={{
            ...commandSearchInputProps,
            'aria-label': t('bestTeams.searchCharacters'),
          }}
          sx={{ flex: 1, minWidth: 0, ...fieldSx }}
        />
        <TextField
          select
          size="small"
          value={element}
          onChange={(e) => setElement(e.target.value as ElementKey | '')}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': t('bestTeams.element') }}
          sx={{ width: { xs: 132, sm: 172 }, flexShrink: 0, ...fieldSx }}
        >
          <MenuItem value="">{t('bestTeams.anyElement')}</MenuItem>
          {allElementKeys.map((key) => (
            <MenuItem key={key} value={key}>
              {t(`sheet_gen:element.${key}`)}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      <Box
        role="group"
        aria-label={t('bestTeams.pool')}
        aria-busy={!characters}
        onKeyDown={moveFocus}
        onFocus={({ target }) => {
          const { key, lock } = target.dataset
          if (key) setLast({ key, lock: lock !== undefined })
        }}
        // (a tile shows its own focus)
        tabIndex={-1}
        sx={{
          ...insetSx,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          outline: 'none',
        }}
      >
        <Box sx={gridSx}>
          {characters
            ? shown
                .slice(0, count)
                .map((c, i) => (
                  <Tile
                    key={c.characterKey}
                    {...c}
                    on={on.has(c.characterKey)}
                    locked={pool.locked.includes(c.characterKey)}
                    lockable={canLock(pool, c.characterKey)}
                    stop={
                      (stop ? stop.key === c.characterKey : i === 0)
                        ? stop?.lock
                          ? 'lock'
                          : 'tile'
                        : undefined
                    }
                    onToggle={toggle}
                    onLock={lock}
                  />
                ))
            : Array.from({ length: 12 }, (_, i) => (
                <Skeleton key={i} variant="rounded" height={TILE} />
              ))}
        </Box>
        {characters && !shown.length && (
          <EmptyLine sx={{ m: 0.75, mt: 0 }}>
            {t('bestTeams.noCharacters')}
          </EmptyLine>
        )}
      </Box>
    </Box>
  )
}

/** The arrows move among the tiles and their locks: along the line, or to the line above or below */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const from = event.target as HTMLElement
  const all = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      '[data-key]:not(:disabled)'
    ),
  ]
  const at = all.indexOf(from)
  if (at < 0) return
  const box = (el: HTMLElement) => el.getBoundingClientRect()
  const line = (way: 1 | -1) =>
    (way > 0 ? all.slice(at + 1) : all.slice(0, at).reverse()).find(
      (el) =>
        (el.dataset['lock'] === undefined) ===
          (from.dataset['lock'] === undefined) &&
        (box(el).top - box(from).top) * way > 1 &&
        Math.abs(box(el).left - box(from).left) < 1
    )
  const to = {
    ArrowRight: () => all[at + 1],
    ArrowLeft: () => all[at - 1],
    ArrowDown: () => line(1),
    ArrowUp: () => line(-1),
    Home: () => all[0],
    End: () => all.at(-1),
  }[event.key]
  if (!to) return
  event.preventDefault()
  to()?.focus()
}

/** A tap considers or ignores the character; its lock keeps it in every team */
const Tile = memo(function Tile({
  characterKey,
  name,
  built,
  on,
  locked,
  lockable,
  stop,
  onToggle,
  onLock,
}: PickerCharacter & {
  on: boolean
  locked: boolean
  lockable: boolean
  /** Which of its two controls the Tab key stops at */
  stop: 'tile' | 'lock' | undefined
  onToggle: (key: CharacterKey) => void
  onLock: (key: CharacterKey) => void
}) {
  const { t } = useTranslation('juanlab')
  const lockLabel = t('bestTeams.lock')
  const atLock = stop === 'lock' && lockable
  const parts = nameParts(characterKey, name)
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        height: TILE,
        minWidth: 0,
        borderRadius: tokens.radius.control,
        overflow: 'hidden',
        border: on ? '1px solid transparent' : hairline,
        ...quickSx,
        ...(on && selectedSx(theme)),
      })}
    >
      <ButtonBase
        data-key={characterKey}
        tabIndex={stop && !atLock ? 0 : -1}
        aria-pressed={on}
        aria-label={`${name}, ${t(built ? 'bestTeams.build' : 'bestTeams.tc')}`}
        onClick={() => onToggle(characterKey)}
        sx={{
          ...quickSx,
          ...insideFocusSx,
          flex: 1,
          minWidth: 0,
          gap: 1,
          pl: 0.75,
          justifyContent: 'flex-start',
          textAlign: 'left',
          fontFamily: 'inherit',
          borderRadius: tokens.radius.control,
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        <Box sx={{ display: 'flex', opacity: on ? 1 : 0.45 }}>
          <MemberAvatar characterKey={characterKey} size={32} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            noWrap
            title={name}
            sx={{
              fontSize: 13,
              fontWeight: 600,
              lineHeight: 1.3,
              color: on ? 'text.primary' : 'text.secondary',
            }}
          >
            {parts.name}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {/* (a Traveler's element: the name alone would not tell them apart) */}
            {parts.element && (
              <Box
                component="span"
                sx={{
                  fontSize: 11,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  color: 'text.secondary',
                }}
              >
                {parts.element}
              </Box>
            )}
            <SourceChip own={built} />
          </Box>
        </Box>
      </ButtonBase>
      <ButtonBase
        data-key={characterKey}
        data-lock=""
        tabIndex={atLock ? 0 : -1}
        aria-pressed={locked}
        aria-label={`${lockLabel}: ${name}`}
        title={lockLabel}
        disabled={!lockable}
        onClick={() => onLock(characterKey)}
        sx={{
          ...quickSx,
          ...pressSx,
          ...insideFocusSx,
          width: { xs: 34, sm: 40 },
          flexShrink: 0,
          borderRadius: tokens.radius.control,
          color: locked ? 'primary.main' : 'text.secondary',
          '&:hover': { color: locked ? 'primary.main' : 'text.primary' },
          '&.Mui-disabled': { opacity: 0.3 },
        }}
      >
        {locked ? (
          <LockRoundedIcon sx={{ fontSize: 18 }} />
        ) : (
          <LockOpenRoundedIcon sx={{ fontSize: 18, opacity: 0.6 }} />
        )}
      </ButtonBase>
    </Box>
  )
})
