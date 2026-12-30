import { Fold, takesFocus } from '@genshin-optimizer/common/ui'
import type { KqmWeapon } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_ONE_COPY,
  kqmExcludedWeapons,
  kqmLockedSets,
  kqmLockedWeapons,
  kqmSets,
  kqmWeaponData,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { artifactAsset, imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  charKeyToLocGenderedCharKey,
  signatureWeapons,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  getArtSetStat,
  getCharWeaponType,
  getWeaponStat,
} from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import {
  ArtifactSetName,
  CharacterName,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CloseIcon from '@mui/icons-material/Close'
import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import SearchIcon from '@mui/icons-material/Search'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  IconButton,
  InputAdornment,
  Popover,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { mainStatLabel } from './format'
import { LockOption, SHORT_STAT } from './KqmWeaponLock'
import {
  clearLockedSets,
  clearLockedWeapons,
  setLockedWeaponRefinement,
  toggleLockedSet,
  toggleLockedWeapon,
} from './kqmLocks'
import { MemberAvatar } from './MemberAvatar'
import { bloomInSx } from './motion'
import { WeaponThumb } from './TeamOptResults'
import { focusSx, hairline, numSx, quickSx, tokens } from './ui'
import { useAhead } from './useAhead'
import type { TeamOptUpdate } from './useTeamOpt'

type LockTab = 'weapons' | 'sets'

/** One-copy weapons another member is locked to alone (`KQM_ONE_COPY`), with who has them */
function lockedElsewhere(
  characterKey: CharacterKey,
  members: readonly TeamOptMember[],
  kqm: TeamOptKqm
) {
  return new Map(
    members.flatMap(({ characterKey: k }) => {
      const locked = k !== characterKey && kqmLockedWeapons(k, kqm)
      const key = locked && locked.length === 1 && locked[0].key
      return key && KQM_ONE_COPY.includes(key) ? [[key, k] as const] : []
    })
  )
}

// (a lock's change replaces what it changes: `kqmLocks`)
const copySettings = (kqm: TeamOptKqm) => ({ ...kqm })

const setRarity = (key: ArtifactSetKey) =>
  Math.max(...((getArtSetStat(key)?.rarities as number[] | undefined) ?? [0]))

/**
 * A member's locks in KQM theorycrafting: the weapons its builds use (the search picks among them,
 * each at its own refinement) and the artifact sets they are made of, whatever the lists; Any
 * (nothing locked) lets the search choose from the ticked ones. One popover with a tab for each.
 * `compact`: a lock button (Setup's member row), else a field (the Weapons window).
 */
export function KqmMemberLock({
  characterKey,
  members,
  kqm: savedKqm,
  setTeamOpt,
  compact = false,
}: {
  characterKey: CharacterKey
  members: readonly TeamOptMember[]
  kqm: TeamOptKqm
  setTeamOpt: (update: TeamOptUpdate) => void
  compact?: boolean
}) {
  const { t } = useTranslation([
    'page_team',
    'weaponNames_gen',
    'artifactNames_gen',
    'charNames_gen',
  ])
  // (its picks show here at once; the page follows once the menu closes)
  const [kqm, update, save] = useAhead(
    savedKqm,
    (edit) =>
      setTeamOpt((o) => {
        edit((o.kqm ??= { ...defaultTeamOptKqm }))
      }),
    copySettings,
    true
  )
  const { gender } = useDBMeta()
  const characterName = t(
    `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`,
    characterKey
  )
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [tab, setTab] = useState<LockTab>('weapons')
  const [search, setSearch] = useState('')
  const query = search.trim().toLocaleLowerCase()
  const listId = useId()
  const lockedWeapons = useMemo(
    () => kqmLockedWeapons(characterKey, kqm) ?? [],
    [characterKey, kqm]
  )
  const lockedSets = useMemo(
    () => kqmLockedSets(characterKey, kqm) ?? [],
    [characterKey, kqm]
  )
  // (each locked weapon another member is locked to alone, one copy of it: none left for this one)
  const starved = useMemo(() => {
    const taken = lockedElsewhere(characterKey, members, kqm)
    return (
      lockedWeapons.length > 0 && lockedWeapons.every((w) => taken.has(w.key))
    )
  }, [characterKey, members, kqm, lockedWeapons])
  const weaponName = (w: KqmWeapon) =>
    `${t(`weaponNames_gen:${w.key}`, w.key)} R${w.refinement}`
  const setName = (key: ArtifactSetKey) => t(`artifactNames_gen:${key}`, key)
  const anyLabel = t('teamOpt.kqm.weaponAny', 'Any')
  const summary = [
    lockedWeapons.map(weaponName).join(', '),
    lockedSets.map(setName).join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
  const open = (e: { currentTarget: HTMLElement }) => {
    countUse('kqm-lock')
    // (each opening starts afresh: on weapons, unless only sets are locked)
    setSearch('')
    setTab(!lockedWeapons.length && lockedSets.length ? 'sets' : 'weapons')
    setAnchor(e.currentTarget)
  }
  const close = () => {
    setAnchor(null)
    save()
  }
  const triggerProps = {
    onClick: open,
    'aria-haspopup': 'dialog' as const,
    'aria-expanded': !!anchor,
    'aria-label': t('teamOpt.kqm.lockLabel', {
      defaultValue: '{{character}} locks: {{locks}}',
      character: characterName,
      locks: summary || anyLabel,
    }),
  }
  const first = lockedWeapons[0]
  const count = lockedWeapons.length + lockedSets.length
  const picture = first ? (
    <WeaponThumb
      weapon={kqmWeaponData(first, characterKey)}
      highlight={compact}
      size={compact ? 28 : 26}
      showRefinement={!compact}
    />
  ) : lockedSets[0] ? (
    <Box
      component="img"
      src={artifactAsset(lockedSets[0], 'flower')}
      alt=""
      sx={{ width: 28, height: 28 }}
    />
  ) : null
  const trigger = compact ? (
    <Tooltip
      arrow
      title={
        count ? (
          <>
            {!!lockedWeapons.length && (
              <Box>
                {t('teamOpt.kqm.lockWeaponsTip', 'Weapons')}:{' '}
                {lockedWeapons.map(weaponName).join(', ')}
              </Box>
            )}
            {!!lockedSets.length && (
              <Box>
                {t('teamOpt.kqm.lockSetsTip', 'Artifact sets')}:{' '}
                {lockedSets.map(setName).join(', ')}
              </Box>
            )}
          </>
        ) : (
          t(
            'teamOpt.kqm.lockTip',
            'Lock weapons or artifact sets (now Any: the search chooses)'
          )
        )
      }
    >
      <ButtonBase
        {...triggerProps}
        sx={(theme) => ({
          ...focusSx,
          position: 'relative',
          flexShrink: 0,
          width: 32,
          height: 32,
          borderRadius: 1,
          color: 'text.disabled',
          '&:hover': {
            color: 'text.primary',
            bgcolor: count
              ? undefined
              : alpha(theme.palette.text.primary, 0.08),
          },
        })}
      >
        {count ? (
          <>
            {picture}
            <Box
              component="span"
              sx={(theme) => ({
                position: 'absolute',
                right: -3,
                bottom: -3,
                width: 15,
                height: 15,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                bgcolor: theme.palette.primary.main,
                color: theme.palette.primary.contrastText,
                boxShadow: `0 0 0 2px ${tokens.raised}`,
              })}
            >
              <LockOutlinedIcon sx={{ fontSize: 10 }} />
            </Box>
            {count > 1 && (
              <Box
                component="span"
                sx={(theme) => ({
                  ...numSx,
                  position: 'absolute',
                  right: -5,
                  top: -5,
                  minWidth: 15,
                  height: 15,
                  px: 0.375,
                  borderRadius: 999,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 10,
                  fontWeight: 700,
                  bgcolor: tokens.raised,
                  color: 'text.primary',
                  boxShadow: `0 0 0 1px ${alpha(theme.palette.text.primary, 0.25)}`,
                })}
              >
                {count}
              </Box>
            )}
          </>
        ) : (
          <LockOpenOutlinedIcon sx={{ fontSize: 18 }} />
        )}
      </ButtonBase>
    </Tooltip>
  ) : (
    <ButtonBase
      {...triggerProps}
      sx={(theme) => ({
        ...quickSx,
        ...focusSx,
        width: '100%',
        minWidth: 0,
        height: 36,
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        pl: count ? 0.5 : 1.25,
        pr: 0.25,
        borderRadius: 1,
        border: `1px solid ${
          count
            ? alpha(theme.palette.primary.main, 0.6)
            : alpha(theme.palette.text.primary, 0.23)
        }`,
        textAlign: 'left',
        fontSize: 14,
        '&:hover': {
          borderColor: count
            ? theme.palette.primary.main
            : theme.palette.text.primary,
        },
      })}
    >
      {picture}
      <Box
        component="span"
        sx={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: count ? 'primary.main' : 'text.secondary',
        }}
      >
        {count === 1 && first ? (
          <WeaponName weaponKey={first.key} />
        ) : count ? (
          summary
        ) : (
          anyLabel
        )}
      </Box>
      {count === 1 && first && (
        <Box
          component="span"
          sx={{ ...numSx, color: 'text.secondary', fontSize: 13 }}
        >
          R{first.refinement}
        </Box>
      )}
      <ArrowDropDownIcon sx={{ color: 'text.secondary' }} />
    </ButtonBase>
  )
  const tabs: { value: LockTab; label: string; count: number }[] = [
    {
      value: 'weapons',
      label: t('teamOpt.kqm.lockWeaponsTab', 'Weapons'),
      count: lockedWeapons.length,
    },
    {
      value: 'sets',
      label: t('teamOpt.kqm.lockSetsTab', 'Artifacts'),
      count: lockedSets.length,
    },
  ]
  return (
    <>
      {trigger}
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transitionDuration={{ enter: 160, exit: 110 }}
        PaperProps={{
          role: 'dialog',
          'aria-label': t('teamOpt.kqm.lockTitle', {
            defaultValue: 'Locks for {{character}}',
            character: characterName,
          }),
          sx: {
            width: 360,
            maxWidth: 'calc(100vw - 24px)',
            height: 'min(500px, calc(100dvh - 32px))',
            maxHeight: 'calc(100vh - 32px)',
            display: 'flex',
            flexDirection: 'column',
            bgcolor: tokens.raised,
            backgroundImage: 'none',
            border: hairline,
            borderRadius: 1,
            overflow: 'hidden',
          },
        }}
      >
        {/* whose locks, the tabs, close: one row */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1,
            pt: 0.75,
            borderBottom: hairline,
          }}
        >
          <MemberAvatar characterKey={characterKey} size={24} />
          <Box
            role="tablist"
            aria-label={t('teamOpt.kqm.lockTabs', 'Lock')}
            sx={{ display: 'flex', gap: 0.5, flex: 1, minWidth: 0 }}
          >
            {tabs.map((option) => {
              const selected = tab === option.value
              return (
                <ButtonBase
                  key={option.value}
                  role="tab"
                  aria-selected={selected}
                  aria-controls={listId}
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={(event) => {
                    if (
                      !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(
                        event.key
                      )
                    )
                      return
                    event.preventDefault()
                    const index =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? 1
                          : Number(tab === tabs[0].value)
                    if (tabs[index].value !== tab) {
                      setTab(tabs[index].value)
                      setSearch('')
                    }
                  }}
                  onClick={() => {
                    setTab(option.value)
                    setSearch('')
                  }}
                  sx={(theme) => ({
                    ...focusSx,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.625,
                    px: 1,
                    pt: 0.5,
                    pb: 0.75,
                    fontSize: 13,
                    fontWeight: 650,
                    color: selected ? 'text.primary' : 'text.secondary',
                    boxShadow: selected
                      ? `inset 0 -2px 0 ${theme.palette.primary.main}`
                      : 'none',
                    '&:hover': { color: 'text.primary' },
                  })}
                >
                  {option.label}
                  {!!option.count && (
                    <Box
                      component="span"
                      sx={(theme) => ({
                        ...numSx,
                        minWidth: 18,
                        height: 18,
                        px: 0.5,
                        borderRadius: 999,
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 11,
                        bgcolor: alpha(theme.palette.primary.main, 0.18),
                        color: 'primary.main',
                      })}
                    >
                      {option.count}
                    </Box>
                  )}
                </ButtonBase>
              )
            })}
          </Box>
          <IconButton
            size="small"
            onClick={close}
            aria-label={t('teamOpt.kqm.weaponLockClose', 'Close')}
            sx={{ color: 'text.secondary', p: 0.5, mb: 0.5 }}
          >
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
        {tab === 'weapons' ? (
          <WeaponsTab
            characterKey={characterKey}
            members={members}
            kqm={kqm}
            locked={lockedWeapons}
            search={search}
            query={query}
            onSearch={setSearch}
            listId={listId}
            onToggle={(key) =>
              update((s) => toggleLockedWeapon(s, characterKey, key))
            }
            onRefinement={(key, refinement) =>
              update((s) =>
                setLockedWeaponRefinement(s, characterKey, key, refinement)
              )
            }
            onAny={() => update((s) => clearLockedWeapons(s, characterKey))}
          />
        ) : (
          <SetsTab
            kqm={kqm}
            locked={lockedSets}
            search={search}
            query={query}
            onSearch={setSearch}
            listId={listId}
            onToggle={(key) =>
              update((s) => toggleLockedSet(s, characterKey, key))
            }
            onAny={() => update((s) => clearLockedSets(s, characterKey))}
          />
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.25,
            py: 0.625,
            borderTop: hairline,
            bgcolor: tokens.inset,
          }}
        >
          <Typography
            role={tab === 'weapons' && starved ? 'alert' : undefined}
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: 11.5,
              color:
                tab === 'weapons' && starved
                  ? 'warning.main'
                  : 'text.secondary',
            }}
          >
            {tab === 'weapons'
              ? starved
                ? t(
                    'teamOpt.kqm.lockWeaponsTaken',
                    'Each of these is another member’s only weapon, and there is one of each: pick another.'
                  )
                : lockedWeapons.length
                  ? t(
                      'teamOpt.kqm.lockWeaponsHint',
                      'Its builds use one of these, the best for the team.'
                    )
                  : t(
                      'teamOpt.kqm.lockWeaponsAnyHint',
                      'Any: the search picks from the ticked weapons.'
                    )
              : lockedSets.length
                ? t(
                    'teamOpt.kqm.lockSetsHint',
                    '4 pieces of one, or 2 + 2 of two of these.'
                  )
                : t(
                    'teamOpt.kqm.lockSetsAnyHint',
                    'Any: the search picks from the ticked sets.'
                  )}
          </Typography>
          <Button
            size="small"
            variant="contained"
            color="primary"
            onClick={close}
            sx={{
              ...giCtaSx,
              minWidth: 0,
              px: 1.25,
              py: 0.375,
              fontSize: 12.5,
              fontWeight: 650,
              boxShadow: 'none',
            }}
          >
            {t('teamOpt.kqm.weaponLockDone', 'Done')}
          </Button>
        </Box>
      </Popover>
    </>
  )
}

/** The search field over a tab's list, its arrow keys moving through the list */
function LockSearch({
  value,
  onChange,
  placeholder,
  label,
  listId,
  active,
  onKeyDown,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label: string
  listId: string
  active: number
  onKeyDown: (e: KeyboardEvent) => void
}) {
  return (
    <Box sx={{ px: 1, py: 0.75 }}>
      <TextField
        size="small"
        fullWidth
        autoFocus={takesFocus()}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        inputProps={{
          'aria-label': label,
          'aria-controls': listId,
          'aria-activedescendant':
            active >= 0 ? `${listId}-${active}` : undefined,
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start" sx={{ mr: 0.5 }}>
              <SearchIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
            </InputAdornment>
          ),
        }}
        sx={{
          '& .MuiInputBase-root': {
            fontSize: 13,
            borderRadius: 1,
            bgcolor: tokens.inset,
            pl: 1,
          },
          '& .MuiInputBase-input': { py: 0.625 },
          '& fieldset': { borderColor: 'transparent' },
        }}
      />
    </Box>
  )
}

/**
 * The arrow keys' place in a list of options (Any first), for the search it was moved in: a new
 * search starts at its first match
 */
function useListCursor(
  query: string,
  options: readonly { disabled: boolean }[],
  listId: string,
  onPick: (index: number) => void
) {
  const [cursor, setCursor] = useState({ query: '', index: -1 })
  const active =
    cursor.query === query
      ? cursor.index
      : query
        ? options.findIndex((o) => !o.disabled)
        : -1
  const setActive = (index: number) => setCursor({ query, index })
  useEffect(() => {
    if (active >= 0)
      document
        .getElementById(`${listId}-${active}`)
        ?.scrollIntoView?.({ block: 'nearest' })
  }, [active, listId])
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !options.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      let i = active < 0 ? (step > 0 ? -1 : 0) : active
      for (let n = 0; n < options.length; n++) {
        i = (i + step + options.length) % options.length
        if (!options[i].disabled) {
          setActive(i)
          break
        }
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const index = active >= 0 ? active : 0
      if (options[index] && !options[index].disabled) onPick(index)
    }
  }
  return { active, onKeyDown }
}

function GroupHeader({ label, count }: { label: string; count: number }) {
  return (
    <Box
      sx={{
        position: 'sticky',
        top: -4,
        zIndex: 1,
        px: 1,
        pt: 0.75,
        pb: 0.25,
        bgcolor: tokens.raised,
        fontSize: 12,
        fontWeight: 600,
        color: 'text.disabled',
        ...numSx,
      }}
    >
      {label} · {count}
    </Box>
  )
}

/** An empty slot: Any, the search choosing */
function AnySlot({
  chosen,
  children,
}: {
  chosen: boolean
  children: ReactNode
}) {
  return (
    <Box
      sx={(theme) => ({
        width: 26,
        height: 26,
        flexShrink: 0,
        borderRadius: 1,
        display: 'grid',
        placeItems: 'center',
        border: `1.5px dashed ${
          chosen
            ? alpha(theme.palette.primary.main, 0.7)
            : alpha(theme.palette.text.primary, 0.25)
        }`,
      })}
    >
      {children}
    </Box>
  )
}

/** The locked ones under a tab's list, folded away while there are none */
function Tray({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <Fold in={open} timeout={200} sx={{ flexShrink: 0 }}>
      <Box
        sx={{
          px: 1.25,
          py: 0.75,
          maxHeight: 148,
          overflowY: 'auto',
          borderTop: hairline,
          bgcolor: tokens.inset,
        }}
      >
        {children}
      </Box>
    </Fold>
  )
}
/** The last ones there were: a tray keeps its content while it folds away */
function useLastFull<T>(list: readonly T[]) {
  const last = useRef(list)
  if (list.length) last.current = list
  return last.current
}
/** The rows that fit a list as it opens: drawn at once, the others right after */
const FIRST_ROWS = 14
const upTo = <T extends { index: number }>(rest: boolean, items: T[]) =>
  rest ? items : items.filter(({ index }) => index <= FIRST_ROWS)
/** False as a list opens, then true (in the background) */
function useRest() {
  const [rest, setRest] = useState(false)
  useEffect(() => startTransition(() => setRest(true)), [])
  return rest
}
/** The same function every time, calling the latest */
function useSteady<A extends unknown[]>(run: (...args: A) => void) {
  const latest = useRef(run)
  latest.current = run
  return useCallback((...args: A) => latest.current(...args), [])
}

/** A weapon of the list: drawn again only when it is the one that changes */
const WeaponRow = memo(function WeaponRow({
  weaponKey,
  refinement,
  characterKey,
  id,
  active,
  chosen,
  holder,
  excluded,
  onPick,
}: {
  weaponKey: WeaponKey
  refinement: number
  characterKey: CharacterKey
  id: string
  active: boolean
  chosen: boolean
  /** Another member whose only weapon it is, one copy of it */
  holder?: CharacterKey
  /** Not ticked in the Weapons window */
  excluded: boolean
  onPick: (key: WeaponKey) => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const unticked = !holder && excluded
  const sub = getWeaponStat(weaponKey)?.subStat?.type
  return (
    <LockOption
      multi
      id={id}
      active={active}
      selected={chosen}
      // (chosen, but another member's only weapon: it can still be unticked)
      disabled={!!holder && !chosen}
      dim={unticked}
      hint={
        unticked ? t('teamOpt.kqm.weaponNotTicked', 'Not ticked') : undefined
      }
      onClick={() => onPick(weaponKey)}
      icon={
        <WeaponThumb
          weapon={kqmWeaponData({ key: weaponKey, refinement }, characterKey)}
          highlight={false}
          size={26}
          showRefinement={false}
        />
      }
      title={<WeaponName weaponKey={weaponKey} />}
      meta={
        holder ? (
          <>
            {t('teamOpt.kqm.weaponLockedFor', 'Locked for')}{' '}
            <CharacterName characterKey={holder} gender={gender} />
          </>
        ) : sub ? (
          t(`teamOpt.kqm.statShort.${sub}`, {
            defaultValue: SHORT_STAT[sub] ?? mainStatLabel(sub),
          })
        ) : undefined
      }
      metaIcon={!holder && sub ? <StatIcon statKey={sub} /> : undefined}
    />
  )
})

/** An artifact set of the list: drawn again only when it is the one that changes */
const SetRow = memo(function SetRow({
  setKey,
  id,
  active,
  chosen,
  excluded,
  onPick,
}: {
  setKey: ArtifactSetKey
  id: string
  active: boolean
  chosen: boolean
  excluded: boolean
  onPick: (key: ArtifactSetKey) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <LockOption
      multi
      id={id}
      active={active}
      selected={chosen}
      dim={excluded}
      hint={
        excluded ? t('teamOpt.kqm.weaponNotTicked', 'Not ticked') : undefined
      }
      onClick={() => onPick(setKey)}
      icon={
        <Box
          component="img"
          src={artifactAsset(setKey, 'flower')}
          alt=""
          sx={{ width: 26, height: 26 }}
        />
      }
      title={<ArtifactSetName setKey={setKey} />}
    />
  )
})

function WeaponsTab({
  characterKey,
  members,
  kqm,
  locked,
  search,
  query,
  onSearch,
  listId,
  onToggle,
  onRefinement,
  onAny,
}: {
  characterKey: CharacterKey
  members: readonly TeamOptMember[]
  kqm: TeamOptKqm
  locked: readonly KqmWeapon[]
  search: string
  query: string
  onSearch: (value: string) => void
  listId: string
  onToggle: (key: WeaponKey) => void
  onRefinement: (key: WeaponKey, refinement: number) => void
  onAny: () => void
}) {
  const { t } = useTranslation(['page_team', 'weaponNames_gen'])
  const weapons = useMemo(
    () => kqmWeapons(characterKey, kqm, { all: true }),
    [characterKey, kqm]
  )
  const excluded = useMemo(() => kqmExcludedWeapons(kqm), [kqm])
  const taken = useMemo(
    () => lockedElsewhere(characterKey, members, kqm),
    [characterKey, members, kqm]
  )
  const chosen = useMemo(() => new Set(locked.map((w) => w.key)), [locked])
  const shownLocks = useLastFull(locked)
  const signature = signatureWeapons[characterKey]
  const showAny = !query
  const { groups, options } = useMemo(() => {
    const shown = query
      ? weapons.filter((w) =>
          `${t(`weaponNames_gen:${w.key}`, w.key)} ${w.key}`
            .toLocaleLowerCase()
            .includes(query)
        )
      : weapons
    const byGroup = new Map<string, KqmWeapon[]>()
    for (const w of shown) {
      const group =
        w.key === signature
          ? 'signature'
          : `${getWeaponStat(w.key)?.rarity ?? 0}`
      byGroup.set(group, [...(byGroup.get(group) ?? []), w])
    }
    const order = [
      'signature',
      ...[...byGroup.keys()]
        .filter((g) => g !== 'signature')
        .sort((a, b) => Number(b) - Number(a)),
    ].filter((g) => byGroup.has(g))
    let index = showAny ? 1 : 0
    const groups = order.map((g) => ({
      key: g,
      label:
        g === 'signature'
          ? t('teamOpt.kqm.weaponGroupSignature', 'Signature')
          : `${g}★`,
      // (the ticked ones first: those the search would try)
      items: byGroup
        .get(g)!
        .map((weapon, i) => ({ weapon, i }))
        .sort(
          (a, b) =>
            Number(excluded.has(a.weapon.key)) -
              Number(excluded.has(b.weapon.key)) || a.i - b.i
        )
        .map(({ weapon }) => ({ weapon, index: index++ })),
    }))
    const options: { key?: WeaponKey; disabled: boolean }[] = [
      ...(showAny ? [{ disabled: false }] : []),
      ...groups.flatMap((g) =>
        g.items.map(({ weapon }) => ({
          key: weapon.key,
          disabled: taken.has(weapon.key) && !chosen.has(weapon.key),
        }))
      ),
    ]
    return { groups, options }
  }, [weapons, query, signature, showAny, taken, chosen, excluded, t])
  const pick = (key: WeaponKey | undefined) => {
    if (key) onToggle(key)
    else if (locked.length) onAny()
  }
  const onRow = useSteady(pick)
  const rest = useRest()
  const { active, onKeyDown } = useListCursor(query, options, listId, (index) =>
    pick(options[index].key)
  )
  const weaponType = getCharWeaponType(characterKey)
  return (
    <>
      <LockSearch
        value={search}
        onChange={onSearch}
        placeholder={t('teamOpt.kqm.weaponSearchCount', {
          defaultValue: 'Search {{count}} weapons',
          count: weapons.length,
        })}
        label={t('teamOpt.kqm.weaponSearch', 'Search weapons')}
        listId={listId}
        active={active}
        onKeyDown={onKeyDown}
      />
      <Box
        id={listId}
        role="listbox"
        aria-multiselectable
        aria-label={t('teamOpt.kqm.lockWeaponsTab', 'Weapons')}
        sx={{ overflowY: 'auto', flex: 1, minHeight: 0, px: 0.5, pb: 0.5 }}
      >
        {showAny && (
          <LockOption
            id={`${listId}-0`}
            active={active === 0}
            selected={!locked.length}
            onClick={() => pick(undefined)}
            icon={
              <AnySlot chosen={!locked.length}>
                <Box
                  component="img"
                  src={imgAssets.weaponTypes?.[weaponType]}
                  alt=""
                  sx={{
                    width: 16,
                    height: 16,
                    opacity: locked.length ? 0.5 : 0.85,
                  }}
                />
              </AnySlot>
            }
            title={t('teamOpt.kqm.weaponAnyTitle', 'Any weapon')}
          />
        )}
        {groups.map((group) => (
          <Box key={group.key} role="group" aria-label={group.label}>
            <GroupHeader label={group.label} count={group.items.length} />
            {upTo(rest, group.items).map(
              ({ weapon: { key, refinement }, index }) => (
                <WeaponRow
                  key={key}
                  weaponKey={key}
                  refinement={refinement}
                  characterKey={characterKey}
                  id={`${listId}-${index}`}
                  active={active === index}
                  chosen={chosen.has(key)}
                  holder={taken.get(key)}
                  excluded={excluded.has(key)}
                  onPick={onRow}
                />
              )
            )}
          </Box>
        ))}
        {!groups.length && (
          <Typography
            sx={{
              px: 1,
              py: 2,
              fontSize: 12.5,
              color: 'text.secondary',
              textAlign: 'center',
            }}
          >
            {t('teamOpt.kqm.weaponNoMatchFor', {
              defaultValue: 'No weapon matches “{{query}}”',
              query: search.trim(),
            })}
          </Typography>
        )}
      </Box>
      {/* the locked ones, each with its refinement, under the list: it stays where it is */}
      <Tray open={!!locked.length}>
        <Box>
          {shownLocks.map((w) => (
            <Box
              key={w.key}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                py: 0.375,
                ...bloomInSx(),
              }}
            >
              <WeaponThumb
                weapon={kqmWeaponData(w, characterKey)}
                highlight={false}
                size={24}
                showRefinement={false}
              />
              <Typography
                sx={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 600 }}
                noWrap
              >
                <WeaponName weaponKey={w.key} />
              </Typography>
              <RefinementPicker
                value={w.refinement}
                label={t('teamOpt.kqm.lockRefinement', {
                  defaultValue: '{{weapon}} refinement',
                  weapon: t(`weaponNames_gen:${w.key}`, w.key),
                })}
                onChange={(r) => onRefinement(w.key, r)}
              />
              <IconButton
                size="small"
                onClick={() => onToggle(w.key)}
                aria-label={t('teamOpt.kqm.lockRemove', {
                  defaultValue: 'Unlock {{name}}',
                  name: t(`weaponNames_gen:${w.key}`, w.key),
                })}
                sx={{ p: 0.25, color: 'text.secondary' }}
              >
                <CloseIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Box>
          ))}
        </Box>
      </Tray>
    </>
  )
}

/** R1–R5 in five small buttons */
function RefinementPicker({
  value,
  label,
  onChange,
}: {
  value: number
  label: string
  onChange: (refinement: number) => void
}) {
  return (
    <Box
      role="radiogroup"
      aria-label={label}
      sx={{ display: 'flex', gap: 0.25, flexShrink: 0 }}
    >
      {[1, 2, 3, 4, 5].map((r) => {
        const on = r === value
        return (
          <ButtonBase
            key={r}
            role="radio"
            aria-checked={on}
            aria-label={`R${r}`}
            onClick={() => onChange(r)}
            sx={(theme) => ({
              ...focusSx,
              ...numSx,
              width: 24,
              height: 22,
              borderRadius: 1,
              fontSize: 11.5,
              fontWeight: on ? 700 : 500,
              color: on ? theme.palette.primary.contrastText : 'text.secondary',
              bgcolor: on ? theme.palette.primary.main : 'transparent',
              '&:hover': {
                bgcolor: on
                  ? theme.palette.primary.main
                  : alpha(theme.palette.text.primary, 0.08),
              },
            })}
          >
            R{r}
          </ButtonBase>
        )
      })}
    </Box>
  )
}

function SetsTab({
  kqm,
  locked,
  search,
  query,
  onSearch,
  listId,
  onToggle,
  onAny,
}: {
  kqm: TeamOptKqm
  locked: readonly ArtifactSetKey[]
  search: string
  query: string
  onSearch: (value: string) => void
  listId: string
  onToggle: (key: ArtifactSetKey) => void
  onAny: () => void
}) {
  const { t } = useTranslation(['page_team', 'artifactNames_gen'])
  const sets = useMemo(() => kqmSets(), [])
  const excluded = useMemo(
    () => new Set(kqm.excludedSets ?? []),
    [kqm.excludedSets]
  )
  const chosen = useMemo(() => new Set(locked), [locked])
  const shownLocks = useLastFull(locked)
  const showAny = !query
  const { groups, options } = useMemo(() => {
    const shown = query
      ? sets.filter((k) =>
          `${t(`artifactNames_gen:${k}`, k)} ${k}`
            .toLocaleLowerCase()
            .includes(query)
        )
      : sets
    let index = showAny ? 1 : 0
    const groups = [5, 4]
      .map((rarity) => ({
        key: `${rarity}`,
        label: `${rarity}★`,
        items: shown
          .filter((k) => setRarity(k) === rarity)
          .map((key, i) => ({ key, i }))
          // (the ticked ones first: those the search would try)
          .sort(
            (a, b) =>
              Number(excluded.has(a.key)) - Number(excluded.has(b.key)) ||
              a.i - b.i
          )
          .map(({ key }) => key),
      }))
      .filter((g) => g.items.length)
      .map((g) => ({
        ...g,
        items: g.items.map((key) => ({ key, index: index++ })),
      }))
    const options: { key?: ArtifactSetKey; disabled: boolean }[] = [
      ...(showAny ? [{ disabled: false }] : []),
      ...groups.flatMap((g) =>
        g.items.map(({ key }) => ({ key, disabled: false }))
      ),
    ]
    return { groups, options }
  }, [sets, query, showAny, excluded, t])
  const pick = (key: ArtifactSetKey | undefined) => {
    if (key) onToggle(key)
    else if (locked.length) onAny()
  }
  const onRow = useSteady(pick)
  const rest = useRest()
  const { active, onKeyDown } = useListCursor(query, options, listId, (index) =>
    pick(options[index].key)
  )
  return (
    <>
      <LockSearch
        value={search}
        onChange={onSearch}
        placeholder={t('teamOpt.kqm.setSearchCount', {
          defaultValue: 'Search {{count}} sets',
          count: sets.length,
        })}
        label={t('teamOpt.kqm.setSearch', 'Search artifact sets')}
        listId={listId}
        active={active}
        onKeyDown={onKeyDown}
      />
      <Box
        id={listId}
        role="listbox"
        aria-multiselectable
        aria-label={t('teamOpt.kqm.lockSetsTab', 'Artifacts')}
        sx={{ overflowY: 'auto', flex: 1, minHeight: 0, px: 0.5, pb: 0.5 }}
      >
        {showAny && (
          <LockOption
            id={`${listId}-0`}
            active={active === 0}
            selected={!locked.length}
            onClick={() => pick(undefined)}
            icon={
              <AnySlot chosen={!locked.length}>
                <Box
                  component="img"
                  src={artifactAsset('GladiatorsFinale', 'flower')}
                  alt=""
                  sx={{
                    width: 18,
                    height: 18,
                    opacity: locked.length ? 0.35 : 0.6,
                    filter: 'grayscale(1)',
                  }}
                />
              </AnySlot>
            }
            title={t('teamOpt.kqm.setAnyTitle', 'Any set')}
          />
        )}
        {groups.map((group) => (
          <Box key={group.key} role="group" aria-label={group.label}>
            <GroupHeader label={group.label} count={group.items.length} />
            {upTo(rest, group.items).map(({ key, index }) => (
              <SetRow
                key={key}
                setKey={key}
                id={`${listId}-${index}`}
                active={active === index}
                chosen={chosen.has(key)}
                excluded={excluded.has(key)}
                onPick={onRow}
              />
            ))}
          </Box>
        ))}
        {!groups.length && (
          <Typography
            sx={{
              px: 1,
              py: 2,
              fontSize: 12.5,
              color: 'text.secondary',
              textAlign: 'center',
            }}
          >
            {t('teamOpt.kqm.setNoMatchFor', {
              defaultValue: 'No set matches “{{query}}”',
              query: search.trim(),
            })}
          </Typography>
        )}
      </Box>
      {/* the locked ones, each removable, under the list: it stays where it is */}
      <Tray open={!!locked.length}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {shownLocks.map((key) => (
            <Box
              key={key}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                maxWidth: '100%',
                height: 26,
                pl: 0.25,
                pr: 0.25,
                borderRadius: 999,
                bgcolor: tokens.raised,
                border: hairline,
                ...bloomInSx(),
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <Box
                component="img"
                src={artifactAsset(key, 'flower')}
                alt=""
                sx={{ width: 20, height: 20 }}
              />
              <Box
                component="span"
                sx={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <ArtifactSetName setKey={key} />
              </Box>
              <IconButton
                size="small"
                onClick={() => onToggle(key)}
                aria-label={t('teamOpt.kqm.lockRemove', {
                  defaultValue: 'Unlock {{name}}',
                  name: t(`artifactNames_gen:${key}`, key),
                })}
                sx={{ p: 0.125, color: 'text.secondary' }}
              >
                <CloseIcon sx={{ fontSize: 13 }} />
              </IconButton>
            </Box>
          ))}
        </Box>
      </Tray>
    </>
  )
}
