import {
  CardThemed,
  InfoTooltipInline,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import { objPathValue } from '@genshin-optimizer/common/util'
import {
  calculateEnergyRecharge,
  energyCalcWeapons,
  resetEnergyCalcMember,
  updateEnergyCalcMember,
} from '@genshin-optimizer/engine/energy'
import type {
  KqmWeaponGroup,
  KqmWeaponSource,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_WEAPON_LIST,
  kqmBuiltRefinement,
  kqmDefaultExcludedWeapons,
  kqmEnergyRelief,
  kqmExcludedWeapons,
  kqmGroupRefinementKey,
  kqmGroupRefinements,
  kqmLockedSets,
  kqmLockedWeapons,
  kqmRuleConditionals,
  kqmSets,
  kqmWeaponGroup,
  kqmWeaponSource,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { artifactAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  TeamOpt,
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  ArtifactSetName,
  ArtifactSetTooltip,
  CharacterName,
} from '@genshin-optimizer/gi/ui'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CloseIcon from '@mui/icons-material/Close'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import SearchIcon from '@mui/icons-material/Search'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Divider,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Portal,
  Skeleton,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode, RefObject } from 'react'
import {
  Suspense,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { KqmMemberLock } from './KqmMemberLock'
import { MemberAvatar } from './MemberAvatar'
import {
  EmptyLine,
  FieldLabel,
  focusSx,
  hairline,
  insetSx,
  numSx,
  Pill,
  quickSx,
  tokens,
  type as typeScale,
  useBatches,
} from './ui'
import type { TeamOptUpdate } from './useTeamOpt'
import type { PassiveStore, WeaponCalcEnergyConfig } from './WeaponChooser'
import {
  isConditional,
  PassiveLines,
  PassiveStoreContext,
  WeaponGroup,
} from './WeaponChooser'

/**
 * KQM mode's passive switches: its own setting for the member if there is one (`''`: off), else
 * the rule-based state (what a run counts; the member's own switches play no part). A switch
 * writes KQM mode's setting, never the loadout's.
 */
function useKqmPassiveStore(
  teamId: string,
  teamOpt: TeamOpt,
  setTeamOpt: (update: TeamOptUpdate) => void
): PassiveStore {
  const database = useDatabase()
  const { attacks } = teamOpt
  // (the rules follow the rotation and the members)
  const rules = useMemo(
    () => kqmRuleConditionals(database, teamId, { attacks }),
    [database, teamId, attacks]
  )
  return useMemo(
    () => ({
      get: (member, path) => {
        const [item, cond] = [path[0], path[path.length - 1]]
        const own = teamOpt.kqm?.passives?.[member.characterKey]?.[item]?.[cond]
        if (own !== undefined) return own || undefined
        return objPathValue(
          (rules[member.characterKey]?.conditional ?? {}) as Record<
            string,
            unknown
          >,
          path as string[]
        ) as string | undefined
      },
      set: (member, path, next) =>
        setTeamOpt((o) => {
          const [item, cond] = [path[0], path[path.length - 1]]
          const kqm = (o.kqm ??= { ...defaultTeamOptKqm })
          const passives = (kqm.passives ??= {})
          const perMember = (passives[member.characterKey] ??= {})
          const perItem = (perMember[item] ??= {})
          perItem[cond] = next ?? ''
        }),
    }),
    [rules, setTeamOpt, teamOpt.kqm?.passives]
  )
}

/** The frame of KQM mode's windows: title, quick picks, then a scrolling body */
export function ChooserFrame({
  title,
  picks,
  onClose,
  children,
  embedded = false,
}: {
  embedded?: boolean
  title: ReactNode
  picks: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      startTransition(() => setReady(true))
    )
    return () => cancelAnimationFrame(id)
  }, [])
  if (embedded)
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{picks}</Box>
        <Suspense fallback={<RowsSkeleton />}>
          {ready ? children : <RowsSkeleton />}
        </Suspense>
      </Box>
    )
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'md' }}
      // (over the KQM dialog, already dimmed: a light backdrop)
      slotProps={{
        backdrop: { sx: { backgroundColor: 'rgba(6, 7, 10, 0.3)' } },
      }}
    >
      <CardThemed>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 2.5,
            pt: 2,
            pb: 1.5,
          }}
        >
          <Typography component="h2" sx={{ ...typeScale.title, flexGrow: 1 }}>
            {title}
          </Typography>
          <IconButton
            onClick={onClose}
            aria-label={t('teamOpt.editor.close', 'Close')}
          >
            <CloseIcon />
          </IconButton>
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0.75,
            px: 2.5,
            pb: 1.5,
          }}
        >
          {picks}
        </Box>
        <Divider />
        <Box
          sx={{
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 2.5,
            maxHeight: '70vh',
            overflowY: 'auto',
          }}
        >
          {/* the frame shows at once; the rows (and their weapons' text) fill in right after */}
          <Suspense fallback={<RowsSkeleton />}>
            {ready ? children : <RowsSkeleton />}
          </Suspense>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

export const sourceNames: Record<KqmWeaponSource, string> = {
  craft: 'Craftable',
  event: 'Event',
  bp: 'Battle Pass',
  fishing: 'Fishing',
  quest: 'Quest',
  console: 'PlayStation',
  starglitter: 'Starglitter shop',
  standard: 'Standard wish',
  gacha: 'Event wish',
}

function RowsSkeleton() {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 0.75,
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
        },
      }}
    >
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder slots
          key={i}
          variant="rounded"
          height={92}
          sx={{ borderRadius: tokens.radius.inset }}
        />
      ))}
    </Box>
  )
}

const virtualWeapon = (key: WeaponKey, refinement: number): ICachedWeapon => ({
  id: `kqm:${key}`,
  key,
  level: 90,
  ascension: 6,
  refinement: refinement as ICachedWeapon['refinement'],
  location: '',
  lock: false,
})

/** The weapon groups turned on and off together, with their labels and what they hold */
function useKqmWeaponGroups(): {
  group: KqmWeaponGroup
  label: string
  short: string
  tip: string
}[] {
  const { t } = useTranslation('page_team')
  return useMemo(
    () => [
      {
        group: 'bp',
        label: t('teamOpt.kqm.groupBp', 'Battle Pass weapons'),
        short: t('teamOpt.kqm.groupBpShort', 'Battle Pass'),
        tip: t(
          'teamOpt.kqm.groupBpTip',
          'The Battle Pass’s weapon choice (Gnostic Hymn). On by default at R1.'
        ),
      },
      {
        group: 'wish4',
        label: t('teamOpt.kqm.groupWish4', '4★ event wish weapons'),
        short: t('teamOpt.kqm.groupWish4Short', '4★ event wish'),
        tip: t(
          'teamOpt.kqm.groupWish4Tip',
          'Only from a weapon banner’s rate-up (event wishes), and the Starglitter shop. Off by default.'
        ),
      },
      {
        group: 'standard4',
        label: t('teamOpt.kqm.groupStandard4', '4★ standard wish weapons'),
        short: t('teamOpt.kqm.groupStandard4Short', '4★ standard wish'),
        tip: t(
          'teamOpt.kqm.groupStandard4Tip',
          'The standard wish pool’s 4★ (Favonius, Sacrificial…), from any banner. On by default at R5.'
        ),
      },
      {
        group: 'standard5',
        label: t('teamOpt.kqm.groupStandard5', '5★ standard wish weapons'),
        short: t('teamOpt.kqm.groupStandard5Short', '5★ standard wish'),
        tip: t(
          'teamOpt.kqm.groupStandard5Tip',
          'The standard banner’s 5★ (Skyward, Aquila Favonia, Wolf’s Gravestone…). Off by default.'
        ),
      },
      {
        group: 'wish5',
        label: t('teamOpt.kqm.groupWish5', '5★ event wish weapons'),
        short: t('teamOpt.kqm.groupWish5Short', '5★ event wish'),
        tip: t(
          'teamOpt.kqm.groupWish5Tip',
          'Only from a weapon banner’s rate-up (event wishes). Off by default. Free 5★ weapons (Exaiphanes Blade) are always on, at R1.'
        ),
      },
    ],
    [t]
  )
}

/** Every weapon the team's members may use (one list per weapon type) */
function kqmTeamWeapons(members: TeamOptMember[], kqm: TeamOptKqm) {
  const types = new Map<WeaponTypeKey, CharacterKey>()
  for (const m of members)
    types.set(getCharWeaponType(m.characterKey), m.characterKey)
  return [...types.values()].flatMap((ck) => kqmWeapons(ck, kqm, { all: true }))
}

/** A group's weapons all on, or (when they all are) all off */
function toggleKqmWeaponGroup(kqm: TeamOptKqm, keys: WeaponKey[]): TeamOptKqm {
  const excluded = kqmExcludedWeapons(kqm)
  const allOn = keys.every((k) => !excluded.has(k))
  for (const k of keys)
    if (allOn) excluded.add(k)
    else excluded.delete(k)
  return {
    ...kqm,
    excludedWeapons: [...excluded],
    weaponList: KQM_WEAPON_LIST,
  }
}

/**
 * A group's weapons counted at the refinements ticked (`values`, one at least): built at the
 * highest, ranked at the others too for comparison (their own refinements, set one by one, are
 * cleared)
 */
function setKqmGroupRefinements(
  kqm: TeamOptKqm,
  group: KqmWeaponGroup,
  keys: WeaponKey[],
  values: number[]
): TeamOptKqm {
  const ticked = [...new Set(values)].sort((a, b) => a - b)
  if (!ticked.length) return kqm
  const refinements = { ...(kqm.refinements ?? {}) }
  for (const k of keys) delete refinements[k]
  const compare = { ...(kqm.compareRefinements ?? {}) }
  if (ticked.length > 1) compare[group] = ticked
  else delete compare[group]
  return {
    ...kqm,
    [kqmGroupRefinementKey[group]]: kqmBuiltRefinement(ticked),
    refinements: Object.keys(refinements).length ? refinements : undefined,
    compareRefinements: Object.keys(compare).length ? compare : undefined,
  }
}

/**
 * The weapons turned on and off together: Battle Pass, 4★ event wish (and Starglitter shop), 5★
 * standard wish, 5★ event wish;
 * each with how many of its weapons are on and the refinement they count at
 */
export function KqmWeaponGroups({
  all,
  excludedKeys,
  teamOpt,
  setTeamOpt,
  single = false,
}: {
  /** juanlab: one refinement each, as nothing compares the others (the best teams' search) */
  single?: boolean
  /** The weapons of the team's weapon types */
  all: WeaponKey[]
  excludedKeys: Set<WeaponKey>
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
}) {
  const { t } = useTranslation('page_team')
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const groups = useKqmWeaponGroups()
  const update = (fn: (kqm: TeamOptKqm) => TeamOptKqm) =>
    setTeamOpt((o) => {
      o.kqm = fn(o.kqm ?? defaultTeamOptKqm)
    })
  const shown = groups.flatMap((g) => {
    const keys = all.filter((k) => kqmWeaponGroup(k) === g.group)
    return keys.length ? [{ ...g, keys }] : []
  })
  if (!shown.length) return null
  return (
    <Box sx={{ ...insetSx, overflow: 'hidden', flexShrink: 0 }}>
      {shown.map(({ group, label, tip, keys }, i) => {
        const on = keys.filter((k) => !excludedKeys.has(k)).length
        const all = on === keys.length
        const compared = kqmGroupRefinements(group, kqm)
        const ticked = single ? [Math.max(...compared)] : compared
        return (
          <Box
            key={group}
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: 1.5,
              rowGap: 0.75,
              pl: 0.75,
              pr: 1.5,
              py: 0.75,
              borderTop: i ? hairline : undefined,
            }}
          >
            <Switch
              size="small"
              checked={all}
              onChange={() => update((kqm) => toggleKqmWeaponGroup(kqm, keys))}
              inputProps={{ 'aria-label': label }}
            />
            <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
              <FieldLabel
                tip={tip}
                sx={{ fontSize: 14, fontWeight: 600, color: 'text.primary' }}
              >
                {label}
              </FieldLabel>
              <Typography sx={{ ...typeScale.label, ...numSx }}>
                {t('teamOpt.kqm.groupOn', {
                  defaultValue: '{{on}} of {{count}} on',
                  on,
                  count: keys.length,
                })}
              </Typography>
            </Box>
            <RefinementToggles
              label={t('teamOpt.kqm.groupRefinement', {
                defaultValue: '{{group}} refinement',
                group: label,
              })}
              ticked={ticked}
              onChange={(values) =>
                update((kqm) =>
                  setKqmGroupRefinements(
                    kqm,
                    group,
                    keys,
                    single ? values.filter((r) => !ticked.includes(r)) : values
                  )
                )
              }
            />
          </Box>
        )
      })}
    </Box>
  )
}

/** KQM mode's weapons: which may be chosen, their passives per member, what energy they give */
/**
 * Changes to KQM's settings kept here and saved once, when a chooser closes (or the page is
 * left): a save writes the team's whole settings, the rotation's attacks with them, too slow for
 * every click. Only KQM's own settings (`TeamOpt.kqm`) may be changed through it.
 */
function useKqmClicks(
  saved: TeamOpt,
  save: (update: TeamOptUpdate) => void
): [TeamOpt, (update: TeamOptUpdate) => void] {
  const [kqm, setKqm] = useState<TeamOptKqm>()
  const teamOpt = useMemo(() => (kqm ? { ...saved, kqm } : saved), [saved, kqm])
  const latest = useRef(teamOpt)
  latest.current = teamOpt
  const saveRef = useRef(save)
  saveRef.current = save
  const queue = useRef<TeamOptUpdate[]>([])
  const flush = useCallback(() => {
    const updates = queue.current
    if (!updates.length) return
    queue.current = []
    saveRef.current((o: TeamOpt) => {
      let next = o
      for (const update of updates) next = update(next) ?? next
      return next
    })
  }, [])
  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      // (the panel closes first, then the save)
      requestAnimationFrame(() => setTimeout(flush))
    }
  }, [flush])
  const update = useCallback((change: TeamOptUpdate) => {
    const { attacks, ...settings } = latest.current.kqm ?? defaultTeamOptKqm
    const draft: TeamOpt = {
      ...latest.current,
      kqm: { ...structuredClone(settings), attacks },
    }
    const next = change(draft) ?? draft
    latest.current = next
    queue.current.push(change)
    setKqm(next.kqm)
  }, [])
  return [teamOpt, update]
}

export function KqmWeaponChooser({
  teamId,
  members,
  teamData,
  teamOpt: savedTeamOpt,
  setTeamOpt: saveTeamOpt,
  onOpenCalculator,
  handSetChange,
  onClose,
  countContainer,
  embedded = false,
}: {
  countContainer?: RefObject<HTMLElement>
  embedded?: boolean
  teamId: string
  members: TeamOptMember[]
  teamData: TeamData | undefined
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
  onOpenCalculator?: () => void
  /** Automatic ER: the change that saves what it keeps set by hand, with its calculator at once */
  handSetChange?: (
    update: (settings: TeamOptEnergyCalculator) => TeamOptEnergyCalculator
  ) => TeamOptUpdate
  onClose: () => void
}) {
  const { t } = useTranslation(['page_team', 'page_weapon', 'weaponNames_gen'])
  const [teamOpt, setTeamOpt] = useKqmClicks(savedTeamOpt, saveTeamOpt)
  const [search, setSearch] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const store = useKqmPassiveStore(teamId, teamOpt, setTeamOpt)
  const optimized = members
  const memberKeys = useMemo(
    () => members.map((m) => m.characterKey),
    [members]
  )
  const groups = useMemo(() => {
    const byType = new Map<WeaponTypeKey, TeamOptMember[]>()
    for (const m of optimized) {
      const type = getCharWeaponType(m.characterKey)
      byType.set(type, [...(byType.get(type) ?? []), m])
    }
    return [...byType].map(([type, wielders]) => ({
      type,
      members: wielders,
      weapons: kqmWeapons(wielders[0].characterKey, kqm, { all: true }).map(
        (w) => virtualWeapon(w.key, w.refinement)
      ),
    }))
  }, [optimized, kqm])
  const all = useMemo(
    () => groups.flatMap((g) => g.weapons.map((w) => w.key)),
    [groups]
  )
  const excludedKeys = useMemo(() => kqmExcludedWeapons(kqm), [kqm])
  const excluded = useMemo(
    () => new Set([...excludedKeys].map((key) => `kqm:${key}`)),
    [excludedKeys]
  )
  const excludedMembers = useMemo(() => {
    const map = kqm.excludedWeaponMembers
    if (!map) return undefined
    return Object.fromEntries(
      Object.entries(map).map(([key, who]) => [`kqm:${key}`, who])
    ) as Record<string, readonly CharacterKey[] | undefined>
  }, [kqm.excludedWeaponMembers])
  const lockedMembers = useMemo(
    () =>
      Object.fromEntries(
        members.flatMap(({ characterKey }) => {
          const locked = kqmLockedWeapons(characterKey, kqm)
          return locked
            ? [[characterKey, locked.map((w) => w.key)] as const]
            : []
        })
      ) as Partial<Record<CharacterKey, WeaponKey[]>>,
    [members, kqm]
  )
  const calcEnergy = useMemo<WeaponCalcEnergyConfig | undefined>(() => {
    if (kqm.energySource !== 'calculator' || !kqm.energyCalculator)
      return undefined
    return {
      calculator: kqm.energyCalculator,
      updateMember: (characterKey, values) =>
        setTeamOpt((o) => {
          const settings = (o.kqm ??= { ...defaultTeamOptKqm })
          if (!settings.energyCalculator) return
          const nextCalc = updateEnergyCalcMember(
            settings.energyCalculator,
            memberKeys,
            characterKey,
            values
          )
          settings.energyCalculator = nextCalc
          const { weapons: estWeapons, refinements: estRefs } =
            energyCalcWeapons(memberKeys, nextCalc, (k) =>
              kqmWeapons(k, settings)
            )
          const estimate = calculateEnergyRecharge(
            memberKeys,
            nextCalc,
            estWeapons,
            estRefs
          )
          if (!estimate.errors.length)
            settings.energyRecharge = estimate.targets
        }),
      resetMember: handSetChange
        ? (characterKey, fields) =>
            setTeamOpt(
              handSetChange((settings) =>
                resetEnergyCalcMember(settings, characterKey, fields)
              )
            )
        : undefined,
      onOpenCalculator,
    }
  }, [
    kqm.energySource,
    kqm.energyCalculator,
    memberKeys,
    setTeamOpt,
    onOpenCalculator,
    handSetChange,
  ])
  // Typing only updates the field: the list follows the deferred query, in the background
  const query = useDeferredValue(search).trim().toLocaleLowerCase()
  // each weapon's searchable text (name, key, source), made once
  const searchText = useMemo(
    () =>
      new Map(
        groups.flatMap((g) =>
          g.weapons.map((w) => [
            w.id,
            `${t(`weaponNames_gen:${w.key}`, w.key)} ${w.key} ${sourceNames[kqmWeaponSource(w.key)]}`.toLocaleLowerCase(),
          ])
        )
      ),
    [groups, t]
  )
  const filteredGroups = useMemo(
    () =>
      groups.map((g) => ({
        ...g,
        filtered: g.weapons.filter(
          (w) =>
            (!selectedOnly || !excluded.has(w.id)) &&
            (!query || !!searchText.get(w.id)?.includes(query))
        ),
      })),
    [groups, selectedOnly, excluded, query, searchText]
  )
  // (a new search shows its matches in batches too, from the first screenful)
  const shown = useBatches(
    filteredGroups.reduce((n, g) => n + g.filtered.length, 0),
    16,
    6,
    `${query}|${selectedOnly}`
  )
  // per weapon, what it saves each member (KQM mode's own value), once per settings change
  const energy = useMemo(
    () => new Map(all.map((key) => [key, kqmEnergyRelief([key], teamOpt)])),
    [all, teamOpt]
  )
  const setExcluded = (
    keys: WeaponKey[],
    clearMembersFor?: Iterable<WeaponKey>
  ) =>
    setTeamOpt((o) => {
      const prev = o.kqm ?? defaultTeamOptKqm
      const nextKeys = [...new Set(keys)]
      let nextMembers = prev.excludedWeaponMembers
        ? { ...prev.excludedWeaponMembers }
        : undefined
      if (nextMembers) {
        for (const k of nextKeys) delete nextMembers[k]
        if (clearMembersFor)
          for (const k of clearMembersFor) delete nextMembers[k]
        if (!Object.keys(nextMembers).length) nextMembers = undefined
      }
      o.kqm = {
        ...prev,
        excludedWeapons: nextKeys,
        excludedWeaponMembers: nextMembers,
        weaponList: KQM_WEAPON_LIST,
      }
    })
  const rarity = (key: WeaponKey) => getWeaponStat(key)?.rarity ?? 0
  // (a quick pick is lit when the selection is exactly what it sets)
  const shownKeys = new Set(all)
  const selectionId = (keys: Iterable<WeaponKey>) =>
    [...new Set(keys)]
      .filter((k) => shownKeys.has(k))
      .sort()
      .join()
  const currentId = selectionId(excludedKeys)
  // The list, rebuilt only when what it shows changes (not on every keystroke in the search)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `setExcluded` only uses `setTeamOpt` and `excludedKeys`
  const list = useMemo(() => {
    const onToggle = (
      weapon: { key: WeaponKey },
      wielders: TeamOptMember[]
    ) => {
      const blocked = kqm.excludedWeaponMembers?.[weapon.key]
      const ticked =
        !excludedKeys.has(weapon.key) &&
        (!blocked?.length ||
          wielders.some(
            (m) =>
              !lockedMembers[m.characterKey] &&
              !blocked.includes(m.characterKey)
          ))
      setExcluded(
        ticked
          ? [...excludedKeys, weapon.key]
          : [...excludedKeys].filter((k) => k !== weapon.key),
        [weapon.key]
      )
    }
    const onToggleMember = (
      weapon: { key: WeaponKey },
      wielders: TeamOptMember[],
      characterKey: CharacterKey
    ) =>
      setTeamOpt((o) => {
        const settings = (o.kqm ??= { ...defaultTeamOptKqm })
        const excl = kqmExcludedWeapons(settings)
        const nextMap = { ...settings.excludedWeaponMembers }
        const unlocked = wielders.filter((m) => !lockedMembers[m.characterKey])
        const ticked =
          !excl.has(weapon.key) &&
          (!nextMap[weapon.key]?.length ||
            unlocked.some(
              (m) => !nextMap[weapon.key]!.includes(m.characterKey)
            ))
        if (!ticked) {
          excl.delete(weapon.key)
          const others = unlocked
            .map((m) => m.characterKey)
            .filter((k) => k !== characterKey)
          if (others.length) nextMap[weapon.key] = others
          else delete nextMap[weapon.key]
        } else {
          const blocked = new Set(nextMap[weapon.key] ?? [])
          if (blocked.has(characterKey)) blocked.delete(characterKey)
          else blocked.add(characterKey)
          if (!unlocked.some((m) => !blocked.has(m.characterKey))) {
            excl.add(weapon.key)
            delete nextMap[weapon.key]
          } else if (blocked.size) {
            nextMap[weapon.key] = [...blocked]
          } else {
            delete nextMap[weapon.key]
          }
        }
        settings.excludedWeapons = [...excl]
        settings.weaponList = KQM_WEAPON_LIST
        if (Object.keys(nextMap).length)
          settings.excludedWeaponMembers = nextMap
        else delete settings.excludedWeaponMembers
      })
    let before = 0
    return (
      <>
        {filteredGroups.map((group) => {
          const { filtered } = group
          // (rows come in batches: the window stays responsive while they fill in)
          const visible = Math.max(0, shown - before)
          before += filtered.length
          if (!filtered.length) return null
          const locks = group.members.flatMap(({ characterKey }) =>
            kqmLockedWeapons(characterKey, kqm) ? [characterKey] : []
          )
          return (
            <WeaponGroup
              key={group.type}
              type={group.type}
              members={group.members}
              minTicked={locks.length === group.members.length ? 0 : 1}
              note={
                <Box>
                  <FieldLabel
                    tip={t(
                      'teamOpt.kqm.weaponLockTip',
                      'Any: the search chooses the member’s weapon from the ticked ones below. Lock one and every build of that member uses it, even if it is not ticked; the others are optimized around it.'
                    )}
                  >
                    {t('teamOpt.kqm.weaponLockRow', 'Lock a weapon')}
                  </FieldLabel>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: {
                        xs: 'minmax(0, 1fr)',
                        sm: 'repeat(2, minmax(0, 1fr))',
                        md: 'repeat(4, minmax(0, 1fr))',
                      },
                      gap: 1,
                      mt: 0.75,
                    }}
                  >
                    {group.members.map(({ characterKey }) => (
                      <Box
                        key={characterKey}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 0.75,
                          minWidth: 0,
                        }}
                      >
                        <MemberAvatar characterKey={characterKey} size={26} />
                        <KqmMemberLock
                          characterKey={characterKey}
                          members={members}
                          kqm={kqm}
                          setTeamOpt={setTeamOpt}
                        />
                      </Box>
                    ))}
                  </Box>
                </Box>
              }
              weapons={filtered}
              allWeapons={group.weapons}
              selectionCounts={{
                allowed: group.weapons.filter((w) => !excluded.has(w.id))
                  .length,
                total: group.weapons.length,
              }}
              visible={visible}
              virtual
              teamData={teamData}
              excluded={excluded}
              excludedMembers={excludedMembers}
              lockedMembers={lockedMembers}
              onToggle={(w) => onToggle(w, group.members)}
              onToggleMember={(w, ck) => onToggleMember(w, group.members, ck)}
              teamMembers={members}
              weaponEnergy={Object.fromEntries(
                group.weapons.map((w) => [w.id, energy.get(w.key) ?? {}])
              )}
              setWeaponEnergy={(id, characterKey, value) =>
                setTeamOpt((o) => {
                  const key = id.replace(/^kqm:/, '') as WeaponKey
                  const k = (o.kqm ??= { ...defaultTeamOptKqm })
                  const energy = (k.weaponEnergy ??= {})
                  energy[key] = {
                    ...energy[key],
                    [characterKey]: Math.max(0, value),
                  }
                })
              }
              memberMinEr={kqm.energyRecharge}
              calcEnergy={calcEnergy}
              onOpenCalculator={onOpenCalculator}
              sourceOf={(w) => {
                const source = kqmWeaponSource(w.key)
                return t(`teamOpt.kqm.source.${source}`, sourceNames[source])
              }}
              onRefinement={(w, r) =>
                setTeamOpt((o) => {
                  const k = (o.kqm ??= { ...defaultTeamOptKqm })
                  k.refinements = { ...k.refinements, [w.key]: r }
                })
              }
              tooFew={t(
                'teamOpt.kqm.tooFewTicked',
                'Select at least one weapon of this type before generating builds.'
              )}
              typeName={t(`page_weapon:weaponType.${group.type}`, group.type)}
            />
          )
        })}
        {filteredGroups.length > 0 &&
          filteredGroups.every((g) => !g.filtered.length) && (
            <EmptyLine>
              {t(
                'teamOpt.kqm.noMatches',
                'No matches. Change the search or turn off Selected only.'
              )}
            </EmptyLine>
          )}
      </>
    )
  }, [
    filteredGroups,
    shown,
    excluded,
    excludedKeys,
    excludedMembers,
    lockedMembers,
    teamData,
    members,
    energy,
    calcEnergy,
    onOpenCalculator,
    kqm,
    setTeamOpt,
    t,
  ])
  return (
    <PassiveStoreContext.Provider value={store}>
      {countContainer && (
        <Portal container={() => countContainer.current}>
          {t('teamOpt.kqm.weaponsCount', {
            defaultValue: '{{count}} weapons',
            count: all.filter((key) => !excludedKeys.has(key)).length,
          })}
        </Portal>
      )}
      <ChooserFrame
        embedded={embedded}
        title={t('teamOpt.kqm.weaponsTitle', 'KQM weapons')}
        onClose={onClose}
        picks={(
          [
            [
              'free',
              t('teamOpt.kqm.defaultSelection', 'Default selection'),
              kqmDefaultExcludedWeapons(),
            ],
            [
              'four',
              t('teamOpt.kqm.allFour', 'All 4★'),
              // (exactly the 4★: the 5★ and the 3★ off)
              all.filter((k) => rarity(k) !== 4),
            ],
            ['all', t('teamOpt.kqm.allWeapons', 'All weapons'), []],
            ['none', t('teamOpt.kqm.clearSelection', 'Clear selection'), all],
          ] as const
        ).map(([id, label, keys]) => (
          <Pill
            key={id}
            selected={
              selectionId(keys) === currentId &&
              (id !== 'all' ||
                !Object.keys(kqm.excludedWeaponMembers ?? {}).length)
            }
            onClick={() =>
              setExcluded(
                [...excludedKeys]
                  .filter((key) => !all.includes(key))
                  .concat([...keys]),
                id === 'all' || id === 'none' ? all : undefined
              )
            }
          >
            {label}
          </Pill>
        ))}
      >
        <KqmWeaponGroups
          all={all}
          excludedKeys={excludedKeys}
          teamOpt={teamOpt}
          setTeamOpt={setTeamOpt}
        />
        {kqm.energySource === 'calculator' && (
          <FieldLabel
            tip={t(
              'teamOpt.kqm.calc.weaponHelp',
              'The preview counts Favonius and flat-energy weapon triggers for members who may use such a weapon here. During optimization they follow each build’s weapon and refinement.'
            )}
            sx={{ alignSelf: 'flex-start' }}
          >
            {t('teamOpt.kqm.calc.weaponMode', 'ER calculated per weapon.')}
          </FieldLabel>
        )}
        <SelectionSearch
          search={search}
          setSearch={setSearch}
          selectedOnly={selectedOnly}
          setSelectedOnly={setSelectedOnly}
          label={t('teamOpt.kqm.searchWeapons', 'Search weapons or sources')}
        />
        {!optimized.length && (
          <EmptyLine>
            {t('teamOpt.kqm.noMembers', 'Select at least one member in Setup.')}
          </EmptyLine>
        )}
        {list}
      </ChooserFrame>
    </PassiveStoreContext.Provider>
  )
}

/** KQM mode's artifact sets: which may be chosen, and their effects per member */
export function KqmSetChooser({
  teamId,
  members,
  teamData,
  teamOpt: savedTeamOpt,
  setTeamOpt: saveTeamOpt,
  onClose,
  countContainer,
  embedded = false,
}: {
  countContainer?: RefObject<HTMLElement>
  embedded?: boolean
  teamId: string
  members: TeamOptMember[]
  teamData: TeamData | undefined
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
  onClose: () => void
}) {
  const { t } = useTranslation(['page_team', 'artifactNames_gen'])
  const [teamOpt, setTeamOpt] = useKqmClicks(savedTeamOpt, saveTeamOpt)
  const [search, setSearch] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const store = useKqmPassiveStore(teamId, teamOpt, setTeamOpt)
  const optimized = members
  const sets = useMemo(() => kqmSets(), [])
  const excludedSets = teamOpt.kqm?.excludedSets
  const excluded = useMemo(() => new Set(excludedSets ?? []), [excludedSets])
  const setExcluded = (keys: ArtifactSetKey[]) =>
    setTeamOpt((o) => {
      o.kqm = {
        ...(o.kqm ?? defaultTeamOptKqm),
        excludedSets: [...new Set(keys)],
      }
    })
  // Typing only updates the field: the list follows the deferred query, in the background
  const query = useDeferredValue(search).trim().toLocaleLowerCase()
  const searchText = useMemo(
    () =>
      new Map(
        sets.map((key) => [
          key,
          `${t(`artifactNames_gen:${key}`, key)} ${key}`.toLocaleLowerCase(),
        ])
      ),
    [sets, t]
  )
  const filteredSets = useMemo(
    () =>
      sets.filter(
        (key) =>
          (!selectedOnly || !excluded.has(key)) &&
          (!query || !!searchText.get(key)?.includes(query))
      ),
    [sets, selectedOnly, excluded, query, searchText]
  )
  const allowedCount = sets.filter((k) => !excluded.has(k)).length
  // (rows come in batches: the drawer opens at once and stays responsive while they fill in)
  const batch = useBatches(
    filteredSets.length,
    10,
    6,
    `${query}|${selectedOnly}`
  )
  // The rows, rebuilt only when what they show changes (not on every keystroke in the search)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `setExcluded` only uses `setTeamOpt` and `excluded`
  const rows = useMemo(
    () =>
      filteredSets
        .slice(0, batch)
        .map((setKey) => (
          <SetRow
            key={setKey}
            setKey={setKey}
            allowed={!excluded.has(setKey)}
            onToggle={() =>
              setExcluded(
                excluded.has(setKey)
                  ? [...excluded].filter((k) => k !== setKey)
                  : [...excluded, setKey]
              )
            }
            wielders={optimized}
            teamData={teamData}
          />
        )),
    [filteredSets, batch, excluded, optimized, teamData, setTeamOpt]
  )
  return (
    <PassiveStoreContext.Provider value={store}>
      {countContainer && (
        <Portal container={() => countContainer.current}>
          {t('teamOpt.kqm.setsCount', {
            defaultValue: '{{count}} artifact sets',
            count: allowedCount,
          })}
        </Portal>
      )}
      <ChooserFrame
        embedded={embedded}
        title={t('teamOpt.kqm.setsTitle', 'KQM artifact sets')}
        onClose={onClose}
        picks={
          <>
            <Pill
              selected={allowedCount === sets.length}
              onClick={() => setExcluded([])}
            >
              {t('teamOpt.kqm.selectAllSets', 'All sets')}
            </Pill>
            <Pill
              selected={allowedCount === 0}
              onClick={() => setExcluded([...sets])}
            >
              {t('teamOpt.kqm.clearSelection', 'Clear selection')}
            </Pill>
          </>
        }
      >
        <SelectionSearch
          search={search}
          setSearch={setSearch}
          selectedOnly={selectedOnly}
          setSelectedOnly={setSelectedOnly}
          label={t('teamOpt.kqm.searchSets', 'Search artifact sets')}
        />
        {excluded.size >= sets.length && (
          <Box
            role="status"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              fontSize: 13,
              color: 'warning.main',
            }}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
            {t(
              'teamOpt.kqm.noSets',
              'No artifact sets selected. Builds will have no set bonus.'
            )}
          </Box>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
          <Typography sx={{ ...typeScale.label, ...numSx, flexGrow: 1 }}>
            {t('teamOpt.weapons.groupCount', {
              defaultValue: '{{allowed}} of {{total}}',
              allowed: allowedCount,
              total: sets.length,
            })}
          </Typography>
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            {optimized.map((m) => (
              <MemberAvatar
                key={m.characterKey}
                characterKey={m.characterKey}
                size={22}
              />
            ))}
          </Box>
        </Box>
        <Box
          sx={{
            display: 'grid',
            gap: 0.75,
            alignItems: 'stretch',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              sm: 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          {!filteredSets.length && (
            <EmptyLine sx={{ gridColumn: '1 / -1' }}>
              {t(
                'teamOpt.kqm.noMatches',
                'No matches. Change the search or turn off Selected only.'
              )}
            </EmptyLine>
          )}
          {rows}
        </Box>
      </ChooserFrame>
    </PassiveStoreContext.Provider>
  )
}

function SetRow({
  setKey,
  allowed,
  onToggle,
  wielders,
  teamData,
}: {
  setKey: ArtifactSetKey
  allowed: boolean
  onToggle: () => void
  wielders: TeamOptMember[]
  teamData: TeamData | undefined
}) {
  const nameId = useId()
  const passives = useMemo(() => {
    const sheet = getArtSheet(setKey)
    return [2, 4].flatMap((n) =>
      (sheet?.setEffectDocument(n as 2 | 4) ?? []).filter(isConditional)
    )
  }, [setKey])
  return (
    <Box
      sx={(theme) => ({
        ...insetSx,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        // (not ticked: quiet, readable again under the pointer; like the weapon rows)
        opacity: allowed ? 1 : 0.5,
        transition: 'opacity .12s, border-color .12s',
        '&:hover': {
          opacity: allowed ? 1 : 0.85,
          borderColor: alpha(theme.palette.text.primary, 0.14),
        },
        '&:focus-within': { opacity: 1 },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
      })}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pl: 0.75,
          pr: 0.5,
          py: 0.75,
        }}
      >
        <Checkbox
          size="small"
          checked={allowed}
          onChange={onToggle}
          sx={{ p: 0.5 }}
          inputProps={{ 'aria-labelledby': nameId }}
        />
        <Box
          component="img"
          src={artifactAsset(setKey, 'flower')}
          alt=""
          // (its picture and name tick it too, like the weapon rows)
          onClick={onToggle}
          sx={{ width: 38, height: 38, flexShrink: 0, cursor: 'pointer' }}
        />
        <ArtifactSetTooltip setKey={setKey}>
          <Typography
            id={nameId}
            onClick={onToggle}
            sx={{
              fontSize: 14,
              fontWeight: 600,
              minWidth: 0,
              cursor: 'pointer',
            }}
            noWrap
          >
            <ArtifactSetName setKey={setKey} />
          </Typography>
        </ArtifactSetTooltip>
      </Box>
      <Box
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          px: 1.5,
          py: 0.75,
          borderTop: hairline,
        }}
      >
        <PassiveLines
          weaponKey={setKey}
          passives={passives}
          wielders={wielders}
          teamData={teamData}
        />
      </Box>
    </Box>
  )
}

/** How many weapons (of the optimized members' types) and sets KQM mode may choose from */
export function kqmChooserCounts(
  members: TeamOptMember[],
  settings: TeamOptKqm | undefined
) {
  const kqm = settings ?? defaultTeamOptKqm
  const weapons = kqmTeamWeapons(members, kqm)
  const excluded = kqmExcludedWeapons(kqm)
  const sets = kqmSets()
  return {
    weapons: {
      allowed: weapons.filter((w) => !excluded.has(w.key)).length,
      total: weapons.length,
    },
    sets: {
      allowed: sets.filter((k) => !kqm.excludedSets?.includes(k)).length,
      total: sets.length,
    },
  }
}

/**
 * A weapon group in KQM Setup: one pill of two parts, its switch (on with all its weapons) and
 * the refinement its weapons count at (a menu, R1 to R5)
 */
/**
 * A group's refinements as toggles, several at once: the builds use the highest; the rankings and
 * charts show each (one stays ticked)
 */
function RefinementToggles({
  label,
  ticked,
  onChange,
}: {
  label: string
  ticked: number[]
  onChange: (values: number[]) => void
}) {
  return (
    <Box
      role="group"
      aria-label={label}
      sx={{
        display: 'inline-flex',
        borderRadius: tokens.radius.pill,
        border: `1px solid ${tokens.hairlineStrong}`,
        overflow: 'hidden',
      }}
    >
      {[1, 2, 3, 4, 5].map((r, i) => {
        const on = ticked.includes(r)
        const last = on && ticked.length === 1
        return (
          <ButtonBase
            key={r}
            aria-pressed={on}
            disabled={last}
            onClick={() =>
              onChange(on ? ticked.filter((x) => x !== r) : [...ticked, r])
            }
            sx={(theme) => ({
              ...numSx,
              ...quickSx,
              ...focusSx,
              minWidth: 40,
              minHeight: 28,
              px: 1,
              fontSize: 12.5,
              fontWeight: 600,
              borderLeft: i ? `1px solid ${tokens.hairlineStrong}` : undefined,
              color: on ? 'text.primary' : 'text.secondary',
              bgcolor: on ? alpha(theme.palette.primary.main, 0.16) : undefined,
              '&.Mui-disabled': { color: 'text.primary' },
              '&:hover': { bgcolor: alpha(theme.palette.text.primary, 0.06) },
            })}
          >
            R{r}
          </ButtonBase>
        )
      })}
    </Box>
  )
}

function GroupPill({
  label,
  short,
  tip,
  on,
  total,
  refinements,
  onToggle,
  onRefinements,
}: {
  label: string
  short: string
  tip: string
  on: number
  total: number
  /** the refinements ticked (the builds use the highest; the rankings show each) */
  refinements: number[]
  onToggle: () => void
  onRefinements: (values: number[]) => void
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const all = on === total
  const part = {
    minHeight: 30,
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: 'nowrap',
    ...quickSx,
    ...focusSx,
  } as const
  return (
    <Box
      sx={(theme) => ({
        display: 'inline-flex',
        alignItems: 'stretch',
        borderRadius: tokens.radius.pill,
        border: `1px solid ${all ? 'transparent' : tokens.hairlineStrong}`,
        ...(all && {
          bgcolor: alpha(theme.palette.primary.main, 0.1),
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.55)}`,
        }),
      })}
    >
      <Tooltip arrow title={tip} enterDelay={400}>
        <ButtonBase
          onClick={onToggle}
          aria-pressed={all}
          aria-label={label}
          sx={{
            ...part,
            gap: 0.75,
            pl: 1.5,
            pr: 1,
            borderRadius: '999px 0 0 999px',
            color: all ? 'text.primary' : 'text.secondary',
            '&:hover': { color: 'text.primary' },
          }}
        >
          {short}
          {on > 0 && !all && (
            <Box
              component="span"
              sx={{ ...numSx, fontWeight: 500, color: 'text.secondary' }}
            >
              {on}/{total}
            </Box>
          )}
        </ButtonBase>
      </Tooltip>
      <ButtonBase
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-label={t('teamOpt.kqm.groupRefinement', {
          defaultValue: '{{group}} refinement',
          group: label,
        })}
        sx={(theme) => ({
          ...part,
          ...numSx,
          pl: 0.875,
          pr: 0.5,
          borderRadius: '0 999px 999px 0',
          borderLeft: `1px solid ${all ? alpha(theme.palette.primary.main, 0.35) : tokens.hairlineStrong}`,
          color: all ? 'text.primary' : 'text.secondary',
          '&:hover': {
            color: 'text.primary',
            bgcolor: alpha(theme.palette.text.primary, 0.06),
          },
        })}
      >
        {refinements.map((r) => `R${r}`).join(' + ')}
        <ArrowDropDownIcon sx={{ fontSize: 18, ml: -0.125 }} />
      </ButtonBase>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        MenuListProps={{
          dense: true,
          'aria-label': t('teamOpt.kqm.groupRefinement', {
            defaultValue: '{{group}} refinement',
            group: label,
          }),
        }}
      >
        {[1, 2, 3, 4, 5].map((r) => {
          const on = refinements.includes(r)
          // (one stays ticked)
          const last = on && refinements.length === 1
          return (
            <MenuItem
              key={r}
              role="menuitemcheckbox"
              aria-checked={on}
              disabled={last}
              onClick={() =>
                onRefinements(
                  on ? refinements.filter((x) => x !== r) : [...refinements, r]
                )
              }
              sx={{ ...numSx, fontSize: 13.5, minWidth: 96, gap: 0.5, pl: 0.5 }}
            >
              <Checkbox
                size="small"
                checked={on}
                tabIndex={-1}
                disableRipple
                sx={{ p: 0.5 }}
              />
              R{r}
            </MenuItem>
          )
        })}
      </Menu>
    </Box>
  )
}

/**
 * KQM Setup's weapons and artifact sets: how many the builds may use, the weapon groups as
 * switches (with the refinement each counts at), and the drawers that choose them one by one
 */
export function KqmPool({
  members,
  teamOpt,
  setTeamOpt,
  onWeapons,
  onSets,
}: {
  members: TeamOptMember[]
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
  onWeapons: () => void
  onSets: () => void
}) {
  const { t } = useTranslation([
    'page_team',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const { gender } = useDBMeta()
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const groupDefs = useKqmWeaponGroups()
  const counts = useMemo(
    () => kqmChooserCounts(members, teamOpt.kqm),
    [members, teamOpt.kqm]
  )
  const groups = useMemo(() => {
    const all = kqmTeamWeapons(members, kqm).map((w) => w.key)
    const excluded = kqmExcludedWeapons(kqm)
    return groupDefs.flatMap((g) => {
      const keys = all.filter((k) => kqmWeaponGroup(k) === g.group)
      if (!keys.length) return []
      const on = keys.filter((k) => !excluded.has(k)).length
      return [{ ...g, keys, on }]
    })
  }, [members, kqm, groupDefs])
  const rowSx = {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr auto', md: '150px 1fr auto' },
    gridTemplateAreas: {
      xs: '"name action" "groups groups"',
      md: '"name groups action"',
    },
    alignItems: 'center',
    columnGap: 2,
    rowGap: 1,
    px: 1.5,
    py: 1.25,
  } as const
  const locks = members.flatMap(({ characterKey }) => {
    const weapons = kqmLockedWeapons(characterKey, kqm)
    return weapons ? [{ characterKey, weapons }] : []
  })
  const setLocks = members.flatMap(({ characterKey }) => {
    const sets = kqmLockedSets(characterKey, kqm)
    return sets ? [{ characterKey, sets }] : []
  })
  const name = (
    label: string,
    allowed: number,
    total: number,
    extra?: ReactNode
  ) => (
    <Box sx={{ gridArea: 'name', minWidth: 0 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{label}</Typography>
      <Typography sx={{ ...typeScale.label, ...numSx }}>
        {t('teamOpt.kqm.poolCount', {
          defaultValue: '{{on}} of {{count}} on',
          on: allowed,
          count: total,
        })}
      </Typography>
      {extra}
    </Box>
  )
  const lockLine = (
    entries: { characterKey: CharacterKey; names: string[] }[],
    label: string
  ) =>
    !!entries.length && (
      <Tooltip
        arrow
        title={entries.map(({ characterKey, names }) => (
          <Box key={characterKey}>
            <CharacterName characterKey={characterKey} gender={gender} />
            {`: ${names.join(', ')}`}
          </Box>
        ))}
      >
        <Box
          aria-label={label}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            mt: 0.5,
            ...typeScale.label,
            color: 'primary.main',
          }}
        >
          <LockOutlinedIcon sx={{ fontSize: 14 }} />
          {entries.map(({ characterKey }) => (
            <MemberAvatar
              key={characterKey}
              characterKey={characterKey}
              size={18}
            />
          ))}
        </Box>
      </Tooltip>
    )
  const locked = lockLine(
    locks.map(({ characterKey, weapons }) => ({
      characterKey,
      names: weapons.map(
        (w) => `${t(`weaponNames_gen:${w.key}`, w.key)} R${w.refinement}`
      ),
    })),
    t('teamOpt.kqm.weaponLocked', 'Weapon locked')
  )
  const setsLocked = lockLine(
    setLocks.map(({ characterKey, sets }) => ({
      characterKey,
      names: sets.map((k) => t(`artifactNames_gen:${k}`, k)),
    })),
    t('teamOpt.kqm.setsLocked', 'Sets locked')
  )
  const choose = (label: string, onClick: () => void) => (
    <Button
      size="small"
      variant="outlined"
      color="inherit"
      startIcon={<TuneOutlinedIcon />}
      onClick={onClick}
      sx={{ gridArea: 'action', justifySelf: 'end', whiteSpace: 'nowrap' }}
    >
      {label}
    </Button>
  )
  return (
    <Box sx={{ ...insetSx, overflow: 'hidden', mt: 1.5 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          pl: 1.5,
          pr: 1,
          py: 0.75,
          minHeight: 48,
          borderBottom: hairline,
        }}
      >
        <Typography
          component="h3"
          sx={{
            ...typeScale.title,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          {t('teamOpt.kqm.pool', 'Weapons and artifact sets')}
          <InfoTooltipInline
            title={t(
              'teamOpt.kqm.compareScopeTip',
              'The weapons and artifact sets the builds may use. Each one is ranked in the results.'
            )}
          />
        </Typography>
      </Box>
      <Box sx={rowSx}>
        {name(
          t('teamOpt.kqm.weaponsList', 'Weapons'),
          counts.weapons.allowed,
          counts.weapons.total,
          locked
        )}
        <Box
          role="group"
          aria-label={t('teamOpt.kqm.poolGroups', 'Weapon groups')}
          sx={{
            gridArea: 'groups',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0.75,
            minWidth: 0,
          }}
        >
          {groups.map(({ group, short, label, tip, keys, on }) => {
            const refinements = kqmGroupRefinements(group, kqm)
            return (
              <GroupPill
                key={group}
                label={label}
                short={short}
                tip={tip}
                on={on}
                total={keys.length}
                refinements={refinements}
                onToggle={() =>
                  setTeamOpt((o) => {
                    o.kqm = toggleKqmWeaponGroup(
                      o.kqm ?? defaultTeamOptKqm,
                      keys
                    )
                  })
                }
                onRefinements={(values) =>
                  setTeamOpt((o) => {
                    o.kqm = setKqmGroupRefinements(
                      o.kqm ?? defaultTeamOptKqm,
                      group,
                      keys,
                      values
                    )
                  })
                }
              />
            )
          })}
        </Box>
        {choose(t('teamOpt.kqm.chooseWeapons', 'Choose weapons'), onWeapons)}
      </Box>
      <Box sx={{ ...rowSx, borderTop: hairline }}>
        {name(
          t('teamOpt.kqm.sets', 'Artifact sets'),
          counts.sets.allowed,
          counts.sets.total,
          setsLocked
        )}
        {choose(t('teamOpt.kqm.chooseSets', 'Choose sets'), onSets)}
      </Box>
    </Box>
  )
}

export function SelectionSearch({
  search,
  setSearch,
  selectedOnly,
  setSelectedOnly,
  label,
}: {
  search: string
  setSearch: (value: string) => void
  selectedOnly: boolean
  setSelectedOnly: (value: boolean) => void
  label: string
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}
    >
      <TextField
        size="small"
        placeholder={label}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          // (Escape clears the search first; the drawer closes on the next one)
          if (e.key === 'Escape' && search) {
            e.stopPropagation()
            setSearch('')
          }
        }}
        inputProps={{ 'aria-label': label }}
        sx={{
          flex: '1 1 220px',
          '& .MuiInputBase-root': { fontSize: 14, pr: 0.5 },
          '& .MuiInputBase-input': { py: 0.875 },
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
          endAdornment: search ? (
            <InputAdornment position="end">
              <IconButton
                size="small"
                aria-label={t('teamOpt.kqm.clearSearch', 'Clear search')}
                onClick={() => setSearch('')}
                sx={{ ...quickSx, ...focusSx }}
              >
                <CloseIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </InputAdornment>
          ) : undefined,
        }}
      />
      <Pill
        selected={selectedOnly}
        onClick={() => setSelectedOnly(!selectedOnly)}
        sx={{ minHeight: 36 }}
      >
        {t('teamOpt.kqm.selectedOnly', 'Selected only')}
      </Pill>
    </Box>
  )
}
