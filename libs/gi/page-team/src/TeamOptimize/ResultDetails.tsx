import { Fold } from '@genshin-optimizer/common/ui'
import type {
  TeamOptEvaluation,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  teamOptHitUIData,
  teamOptResultGear,
  teamOptSheetUIData,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  TeamDataOverrides,
  TeamOptHit,
} from '@genshin-optimizer/engine/team'
import {
  getTeamDataWith,
  teamOptExtraBuffs,
  teamOptMembers,
  teamRotationHitsAsync,
} from '@genshin-optimizer/engine/team'
import {
  allLunarReactionKeys,
  allStellarReactionKeys,
  type CharacterKey,
  type GenderKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  basicStats,
  DataContext,
  FieldDisplayList,
  NodeFieldDisplay,
  resolveInfo,
} from '@genshin-optimizer/gi/ui'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'
import {
  allAdditive,
  allAmplifying,
  allElements,
  allInputPremodKeys,
  allTransformative,
} from '@genshin-optimizer/gi/wr-types'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import {
  alpha,
  Box,
  ButtonBase,
  ListItem,
  Skeleton,
  Typography,
} from '@mui/material'
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AttackName, useAttackInfo, variantColor } from './AttackName'
import {
  groupAttacks,
  type MemberGear,
  SHARED_CREDIT,
  sharedFromOthers,
  shownHits,
} from './attackGroups'
import { buffsForAttacker, type TeamBuff } from './buffs'
import type { ExpandStore } from './expandStore'
import { formatGain, formatHits, formatRate } from './format'
import { useHitTwice } from './HitTwice'
import {
  PartConditions,
  type PartLabel,
  PartName,
  useGroupParts,
} from './MemberRotation'
import {
  focusSx,
  hairline,
  memberName,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from './ui'

/** Each member's final stats and attacks with the result, and with what is equipped now */
export interface ResultDetailsData {
  /** Per member: its Basic Stats (as on its page) with the result */
  after: Partial<Record<CharacterKey, [string, CalcResult][]>>
  /** ...and with what is equipped now */
  now: Partial<Record<CharacterKey, Partial<Record<string, CalcResult>>>>
  /** Per member: its data with the result (where the formulas' values come from) */
  data: Partial<Record<CharacterKey, UIData>>
  /** Per member: its other damage stats that are not 0 (DMG Bonus, crit for one attack type...) */
  extras: Partial<Record<CharacterKey, [string, CalcResult][]>>
  /** ...and with what is equipped now */
  nowExtras: Partial<Record<CharacterKey, Partial<Record<string, CalcResult>>>>
  /**
   * Per member: its Basic Stats unbuffed, as its character screen shows them (`teamOptSheetUIData`),
   * with the result, its data, and with what is equipped now
   */
  sheet?: Partial<Record<CharacterKey, [string, CalcResult][]>>
  sheetData?: Partial<Record<CharacterKey, UIData>>
  nowSheet?: Partial<Record<CharacterKey, Partial<Record<string, CalcResult>>>>
  /**
   * Per member and attack: its hits with the result, run by run, each with its formula (absent:
   * still computing, after the stats)
   */
  hits?: Partial<Record<CharacterKey, TeamOptHit[][]>>
  /** ...and with what is equipped now */
  nowHits?: Partial<Record<CharacterKey, TeamOptHit[][]>>
}

/**
 * The stats behind a member's damage that its Basic Stats leave out: DMG Bonus by attack, element
 * and reaction, flat DMG increases, crit for one attack type, Lunar and Stellar multipliers, the
 * enemy's DEF taken away, Shield Strength
 */
const EXTRA_STATS = allInputPremodKeys.filter(
  (key) =>
    /(_dmg_|_dmgInc|_critRate_|_critDMG_|_baseDmg_|_specialDmg_|_reactionDmgInc|_directDmgInc|_mult_)$/.test(
      key
    ) ||
    key === 'enemyDefRed_' ||
    key === 'enemyDefIgn_' ||
    key === 'shield_'
)

const REACTIONS: ReadonlySet<string> = new Set([
  ...allTransformative,
  ...allAmplifying,
  ...allAdditive,
  ...allLunarReactionKeys,
  ...allStellarReactionKeys,
])
const ELEMENTS: ReadonlySet<string> = new Set(allElements)

/** The elements and reactions a member's attacks deal (as their display names the hits) */
export function attackKinds(
  data: UIData,
  attacks: readonly TeamOptAttack[]
): Set<string> {
  const kinds = new Set<string>()
  for (const attack of attacks) {
    const node = data.getDisplayAt(attack.path)
    const info = node?.info && resolveInfo(node.info)
    for (const kind of [
      info?.variant,
      info?.subVariant,
      attack.reaction,
      attack.element,
    ])
      if (kind) kinds.add(kind)
  }
  return kinds
}

/**
 * A member's extra stats (`EXTRA_STATS`) that are not 0 and not among `shown`; one for an element
 * or a reaction only when its attacks deal it (a team's Lunar-Bloom bonus means nothing to a
 * member who never triggers it)
 */
export function extraStats(
  data: UIData,
  shown: readonly string[],
  kinds: ReadonlySet<string>
): [string, CalcResult][] {
  return EXTRA_STATS.flatMap((key) => {
    if (shown.includes(key)) return []
    const prefix = key.slice(0, key.indexOf('_'))
    if ((REACTIONS.has(prefix) || ELEMENTS.has(prefix)) && !kinds.has(prefix))
      return []
    const calc = data.get(input.total[key as keyof typeof input.total])
    return calc.value ? [[key, calc] as [string, CalcResult]] : []
  })
}

/** An attack's damage per rotation: each run's hits times one of its hits */
const attackTotal = (runs: readonly TeamOptHit[] | undefined) =>
  runs?.reduce((total, run) => total + run.hits * (run.hit?.value ?? 0), 0)

/** The part of an attack's damage that counts for its member (a shared reaction: by its stats) */
const ownPart = (
  evaluation: TeamOptEvaluation | undefined,
  characterKey: CharacterKey,
  i: number
) => {
  const shared = evaluation?.shared?.[characterKey]?.[i]
  const damage = evaluation?.attacks[characterKey]?.[i]
  return shared && damage ? (shared[characterKey] ?? 0) / damage : 1
}

/** Per result's builds (the same while its rankings come in, which give a new result each) */
const cache = new WeakMap<object, Map<string, ResultDetailsData>>()
/**
 * A computation under way (a prefetch and an opening share it), and its stats once known; it stops
 * when no card waits for it any more (the result was replaced)
 */
interface Pending {
  task: Promise<ResultDetailsData | undefined>
  stats?: ResultDetailsData
  listeners: Set<(stats: ResultDetailsData) => void>
}
const pending = new WeakMap<object, Map<string, Pending>>()

/**
 * The details of `result` for `key`, computed in slices with the page's other tasks between them;
 * undefined once `isCancelled`
 */
async function computeDetails(
  database: ReturnType<typeof useDatabase>,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  result: TeamOptResult,
  /** The stats, before the hits (most of the time) are computed */
  onStats: (stats: ResultDetailsData) => void,
  isCancelled: () => boolean
): Promise<ResultDetailsData | undefined> {
  await yieldTask()
  if (isCancelled()) return undefined
  const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const gear = teamOptResultGear(database, teamId, result)
  const rotation = {
    attacks: teamOpt.attacks,
    mainStatAssumptionLevel: teamOpt.assumeMaxMain ? 20 : 0,
    onField: teamOpt.onField,
    ...teamOptExtraBuffs(teamOpt, keys),
  }
  const after = teamOptHitUIData(database, teamId, gender, teamOpt, result)
  const now = teamOptHitUIData(database, teamId, gender, teamOpt)
  const sheet = teamOptSheetUIData(database, teamId, gender, teamOpt, result)
  const nowSheet = teamOptSheetUIData(database, teamId, gender, teamOpt)
  const value: ResultDetailsData = {
    after: {},
    now: {},
    extras: {},
    nowExtras: {},
    data: after ?? {},
    sheet: {},
    sheetData: sheet ?? {},
    nowSheet: {},
  }
  for (const characterKey of keys) {
    const a = after?.[characterKey]
    const n = now?.[characterKey]
    const basic = a && basicStats(a)
    const shown = basic?.map(([k]) => k) ?? []
    if (a && basic) {
      value.after[characterKey] = basic
      value.extras[characterKey] = extraStats(
        a,
        shown,
        attackKinds(a, teamOpt.attacks[characterKey] ?? [])
      )
    }
    const s = sheet?.[characterKey]
    if (s) value.sheet![characterKey] = basicStats(s)
    const ns = nowSheet?.[characterKey]
    if (ns) value.nowSheet![characterKey] = Object.fromEntries(basicStats(ns))
    if (n) {
      value.now[characterKey] = Object.fromEntries(basicStats(n))
      value.nowExtras[characterKey] = Object.fromEntries(
        (value.extras[characterKey] ?? []).map(([k]) => [
          k,
          n.get(input.total[k as keyof typeof input.total]),
        ])
      )
    }
  }
  onStats({ ...value })
  const hits = await teamRotationHitsAsync(
    [database, teamId, gender, { ...rotation, ...gear }],
    isCancelled
  )
  if (isCancelled()) return undefined
  const nowHits = await teamRotationHitsAsync(
    [database, teamId, gender, rotation],
    isCancelled
  )
  if (isCancelled()) return undefined
  return { ...value, hits: hits ?? {}, nowHits: nowHits ?? {} }
}

/**
 * What the expanded result cards show, kept per result: computed once the page is idle after the
 * result shows (so the cards open on it at once), or at once when they are opened first, in slices
 * either way (a team's hits take up to a second); `version` (e.g. after equipping the result)
 * computes "now" again.
 */
export function useResultDetails(
  teamId: string,
  teamOpt: TeamOpt,
  result: TeamOptResult,
  /** The cards are open: computed at once then (else once the page is idle) */
  open: ExpandStore,
  version: unknown
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (what they are read from: the result's builds and weapons)
  const subject: object = result.builds
  const key = JSON.stringify([gender, version, result.weapons ?? {}])
  // (whose they are: a result's details are never shown for another)
  const [state, setState] = useState<{
    subject: object
    key: string
    details: ResultDetailsData
  }>()
  const setDetails = (details: ResultDetailsData) =>
    setState({ subject, key, details })
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `gender`, `version` and the weapons, `subject` for the result
  useEffect(() => {
    const cached = cache.get(subject)?.get(key)
    if (cached) {
      setDetails(cached)
      return undefined
    }
    let cancelled = false
    const onStats = (stats: ResultDetailsData) => {
      if (!cancelled) setDetails(stats)
    }
    let entry: Pending | undefined
    let started = false
    const start = () => {
      if (started) return
      started = true
      const perResult = pending.get(subject) ?? new Map<string, Pending>()
      pending.set(subject, perResult)
      entry = perResult.get(key)
      if (!entry) {
        const created: Pending = {
          listeners: new Set(),
          task: undefined as never,
        }
        created.task = computeDetails(
          database,
          teamId,
          gender,
          teamOpt,
          result,
          (stats) => {
            created.stats = stats
            for (const listener of created.listeners) listener(stats)
          },
          () => !created.listeners.size
        ).then((value) => {
          if (perResult.get(key) === created) perResult.delete(key)
          if (value) {
            const done = cache.get(subject) ?? new Map()
            done.set(key, value)
            cache.set(subject, done)
          }
          return value
        })
        entry = created
        perResult.set(key, created)
      }
      if (entry.stats) onStats(entry.stats)
      entry.listeners.add(onStats)
      const own = entry
      void own.task.then((value) => {
        own.listeners.delete(onStats)
        if (!cancelled && value) setDetails(value)
      })
    }
    if (open.get()) start()
    const unsubscribe = open.subscribe(() => {
      if (open.get()) start()
    })
    const idle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(start, { timeout: 4000 })
        : undefined
    const timer = idle === undefined ? setTimeout(start, 1500) : undefined
    return () => {
      cancelled = true
      unsubscribe()
      entry?.listeners.delete(onStats)
      if (idle !== undefined) cancelIdleCallback(idle)
      clearTimeout(timer)
    }
  }, [open, database, teamId, teamOpt, subject, key])
  // (kept while the cards fold away: they show it until they are closed)
  return state?.subject === subject && state.key === key
    ? state.details
    : cache.get(subject)?.get(key)
}

/**
 * The stats window's figures for builds another tab made (KQM's, as `overrides`): each member's
 * Basic Stats and other damage stats with them, worked out once it opens. No attacks' damage: that
 * tab shows it its own way.
 */
export function useOverrideDetails(
  teamId: string,
  overrides: TeamDataOverrides | undefined,
  attacks: TeamOpt['attacks'] | undefined,
  enabled: boolean
): ResultDetailsData | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [state, setState] = useState<{
    overrides: TeamDataOverrides
    details: ResultDetailsData
  }>()
  const ready = !!overrides && state?.overrides === overrides
  useEffect(() => {
    if (!enabled || !overrides || ready) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    // (after the window that asked for them has painted: a timer alone often runs before it)
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(work, 0)
    })
    const work = () => {
      const data = getTeamDataWith(database, teamId, overrides)
      const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
      const active = keys.find((k) => data?.[k])
      if (!data || !active) return
      const ui = uiDataForTeam(
        { [active]: data[active], ...data },
        gender,
        active
      )
      const details: ResultDetailsData = {
        after: {},
        now: {},
        extras: {},
        nowExtras: {},
        data: {},
      }
      for (const characterKey of keys) {
        const target = ui[characterKey]?.target
        if (!target) continue
        const basic = basicStats(target)
        details.data[characterKey] = target
        details.after[characterKey] = basic
        details.extras[characterKey] = extraStats(
          target,
          basic.map(([key]) => key),
          attackKinds(target, attacks?.[characterKey] ?? [])
        )
      }
      setState({ overrides, details })
    }
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [enabled, overrides, ready, attacks, database, teamId, gender])
  return ready ? state?.details : undefined
}

/** A section's label in an expanded card (sentence case, as every label) */
const labelSx = { ...type.label, display: 'block', fontWeight: 600 } as const

/** The stat and damage rows: the character page's, a little denser */
export const listSx = {
  m: 0,
  '& .MuiListItem-root': { px: 1, py: 0.25 },
  '& .MuiTypography-root': { fontSize: '0.8125rem' },
} as const

/** A card's stat rows: plain lines between hairlines; a row's formula (?) comes up on hover */
const statsSx = {
  m: 0,
  borderRadius: 0,
  bgcolor: 'transparent',
  '> .MuiListItem-root:nth-of-type(odd), > .MuiListItem-root:nth-of-type(even)':
    { backgroundColor: 'transparent' },
  '> .MuiListItem-root + .MuiListItem-root': { borderTop: hairline },
  '& .MuiListItem-root': { px: 0.25, py: 0.375 },
  '& .MuiTypography-root': { fontSize: '0.8125rem' },
  '@media (hover: hover)': {
    '& [data-testid="HelpIcon"]': { opacity: 0, transition: 'opacity .12s' },
    '& .MuiListItem-root:hover [data-testid="HelpIcon"]': { opacity: 0.8 },
  },
} as const

/**
 * A member's final stats with the result, as its page shows them: every value with its formula
 * (the ? on each row), against what is equipped now. Stats that are 0 are left out, but for its
 * element's DMG Bonus; its other damage stats follow when not 0 (its attacks' damage is folded
 * under them, `MemberDamageFold`).
 * Memoized: its card re-renders on a toggle's press, these rows need not.
 */
export const MemberDetails = memo(function MemberDetails({
  characterKey,
  details,
  compare = false,
}: {
  characterKey: CharacterKey
  details: ResultDetailsData | undefined
  /** Changes against the equipped build are shown */
  compare?: boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const [view, setView] = useState<'final' | 'unbuffed'>('final')
  const sheetRows = details?.sheet?.[characterKey]
  const unbuffed = view === 'unbuffed' && !!sheetRows
  const data = unbuffed
    ? details?.sheetData?.[characterKey]
    : details?.data[characterKey]
  const stats = unbuffed ? sheetRows : details?.after[characterKey]
  const now = !compare
    ? undefined
    : unbuffed
      ? details?.nowSheet?.[characterKey]
      : details?.now[characterKey]
  const extras = unbuffed ? undefined : details?.extras[characterKey]
  const nowExtras = compare ? details?.nowExtras[characterKey] : undefined
  // the rows' formulas are this member's
  const context = useMemo(() => data && { data, teamData: {} as never }, [data])
  if (!details)
    return (
      <Box
        aria-busy
        sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
      >
        <Skeleton variant="text" width={72} sx={{ fontSize: 12.5 }} />
        {Array.from({ length: 10 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders, all alike
          <Skeleton key={i} variant="rounded" height={22} />
        ))}
      </Box>
    )
  if (!context) return null
  const ownBonus = `${getCharEle(characterKey)}_dmg_`
  const section = (title: string, body: ReactNode, aside?: ReactNode) => (
    <Box component="section" aria-label={title}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          mb: 0.5,
        }}
      >
        <Typography component="span" sx={labelSx}>
          {title}
        </Typography>
        {aside && (
          <Typography sx={{ ...type.label, fontWeight: 400 }}>
            {aside}
          </Typography>
        )}
      </Box>
      {body}
    </Box>
  )
  return (
    <DataContext.Provider value={context}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {!!sheetRows && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Segmented
              size="small"
              aria-label={t('teamOpt.result.statsView', 'Stats shown')}
              value={view}
              onChange={setView}
              options={[
                {
                  value: 'final',
                  label: t('teamOpt.result.statsFinal', 'Final'),
                  tip: t(
                    'teamOpt.result.statsHitsTip',
                    'With the team’s buffs, resonance and effects, as most of this character’s hits have them'
                  ),
                },
                {
                  value: 'unbuffed',
                  label: t('teamOpt.result.statsUnbuffed', 'Unbuffed'),
                  tip: t(
                    'teamOpt.result.statsUnbuffedTip',
                    'As the character screen shows them: this build alone, without teammates’ buffs, resonance, extra buffs or effects that need a condition'
                  ),
                },
              ]}
            />
          </Box>
        )}
        {section(
          unbuffed
            ? t('teamOpt.result.statsSheet', 'Unbuffed stats')
            : t('teamOpt.result.stats', 'Final stats'),
          <FieldDisplayList sx={statsSx}>
            {stats?.map(([key, calc]) => (
              <NodeFieldDisplay
                key={key}
                calcRes={calc}
                compareCalcRes={now?.[key]}
                component={ListItem}
                showZero={key === 'eleMas' || key === ownBonus}
              />
            ))}
          </FieldDisplayList>,
          compare && t('teamOpt.result.vsCurrent', 'change vs current build')
        )}
        {!!extras?.length &&
          section(
            t('teamOpt.result.bonuses', 'Bonuses'),
            <FieldDisplayList sx={statsSx}>
              {extras.map(([key, calc]) => (
                <NodeFieldDisplay
                  key={key}
                  calcRes={calc}
                  compareCalcRes={nowExtras?.[key]}
                  component={ListItem}
                />
              ))}
            </FieldDisplayList>
          )}
      </Box>
    </DataContext.Provider>
  )
})

/** A member's attacks' damage, unfolded (the stats modal's own section) */
export const MemberDamagePanel = memo(function MemberDamagePanel({
  characterKey,
  details,
  result,
  teamOpt,
  rotationTime,
  compare = false,
  teamData,
  buffs,
  onField,
  gear,
}: {
  characterKey: CharacterKey
  details: ResultDetailsData | undefined
  /** What each member's stats add to the reactions they share */
  result: Pick<TeamOptResult, 'after' | 'before'>
  teamOpt: TeamOpt
  rotationTime?: number
  compare?: boolean
  teamData: TeamData | undefined
  buffs: readonly TeamBuff[]
  onField: CharacterKey
  gear?: MemberGear
}) {
  const data = details?.data[characterKey]
  const context = useMemo(() => data && { data, teamData: {} as never }, [data])
  if (!context) return <Skeleton variant="rounded" height={120} />
  return (
    <DataContext.Provider value={context}>
      <MemberDamage
        characterKey={characterKey}
        data={context.data}
        attacks={teamOpt.attacks}
        evaluation={result.after}
        before={compare ? result.before : undefined}
        hits={details?.hits?.[characterKey]}
        nowHits={compare ? details?.nowHits?.[characterKey] : undefined}
        pending={!details?.hits}
        rotationTime={rotationTime}
        teamData={teamData}
        buffs={buffs}
        onField={onField}
        gear={gear}
      />
    </DataContext.Provider>
  )
})

/**
 * A member's attacks' damage: grouped as the rotation groups them, most damage first; one opens
 * to its hits (and a group to its parts), an attack's hits that get different buffs listed apart
 */
const MemberDamage = memo(function MemberDamage({
  characterKey,
  data,
  attacks: teamAttacks,
  evaluation,
  before: beforeEvaluation,
  hits,
  nowHits,
  pending,
  rotationTime,
  teamData,
  buffs,
  onField,
  gear,
}: {
  characterKey: CharacterKey
  data: UIData
  /** Every member's */
  attacks: TeamOpt['attacks']
  evaluation: TeamOptEvaluation
  before: TeamOptEvaluation | undefined
  hits: TeamOptHit[][] | undefined
  nowHits: TeamOptHit[][] | undefined
  /** The hits are still being computed */
  pending: boolean
  rotationTime?: number
  teamData: TeamData | undefined
  buffs: readonly TeamBuff[]
  onField: CharacterKey
  gear?: MemberGear
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const hitTwiceOf = useHitTwice()
  const attacks = teamAttacks[characterKey]
  const groups = useMemo(() => groupAttacks(attacks ?? []), [attacks])
  const ownBuffs = useMemo(
    () => buffsForAttacker(buffs, characterKey),
    [buffs, characterKey]
  )
  const parts = useGroupParts(
    groups,
    attacks ?? [],
    onField,
    ownBuffs,
    teamData,
    gear
  )
  const list = attacks ?? []
  const fromOthers = sharedFromOthers(evaluation, teamAttacks, characterKey)
  const othersBefore = sharedFromOthers(
    beforeEvaluation,
    teamAttacks,
    characterKey
  )
  if (!list.length && !fromOthers.length)
    return (
      <Typography sx={{ ...type.label, fontWeight: 400 }}>
        {t('teamOpt.result.noAttacks', 'No attacks in the rotation.')}
      </Typography>
    )
  if (pending)
    return (
      <Box
        aria-busy
        sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}
      >
        {groups.slice(0, 6).map(({ key }) => (
          <Skeleton key={key} variant="rounded" height={38} />
        ))}
      </Box>
    )
  const totalOf = (of: readonly number[]) =>
    of.reduce(
      (sum, i) =>
        sum +
        (attackTotal(hits?.[i]) ?? 0) * ownPart(evaluation, characterKey, i),
      0
    )
  const beforeOf = (of: readonly number[]) => {
    if (!nowHits) return undefined
    let sum = 0
    for (const i of of) {
      const before = attackTotal(nowHits[i])
      if (before === undefined) return undefined
      sum += before * ownPart(beforeEvaluation, characterKey, i)
    }
    return sum
  }
  // (parts that differ only in gear nobody holds: their runs side by side, hits added)
  const runsOf = (
    source: TeamOptHit[][] | undefined,
    of: readonly number[]
  ) => {
    const lists = of.map((i) => source?.[i] ?? [])
    const [first = []] = lists
    return lists.every((l) => l.length === first.length)
      ? first.map((run, r) => ({
          ...run,
          hits:
            lists.reduce((sum, l) => sum + l[r].hits, 0) /
            (1 + shownHits(of.map((i) => list[i])).twice),
        }))
      : first
  }
  const hitRuns = (of: readonly number[], part: boolean) => (
    <HitRuns
      runs={runsOf(hits, of)}
      nowRuns={nowHits && runsOf(nowHits, of)}
      hits={part ? shownHits(of.map((i) => list[i])).hits : undefined}
    />
  )
  const rows = groups
    .map((group) => ({ ...group, total: totalOf(group.indices) }))
    .sort((a, b) => b.total - a.total)
  const memberTotal =
    rows.reduce((sum, row) => sum + row.total, 0) +
    fromOthers.reduce((sum, { damage }) => sum + damage, 0)
  const sharedNote = (
    <Typography sx={{ ...type.label, fontWeight: 400 }}>
      {t('teamOpt.sharedCredit', SHARED_CREDIT)}
    </Typography>
  )
  const hitsText = (of: readonly TeamOptAttack[]) => {
    const { hits: seen, twice } = shownHits(of)
    const hitTwice = hitTwiceOf(twice)
    return [
      t('teamOpt.result.attackHits', {
        hits: formatHits(seen),
        defaultValue: '×{{hits}} per rotation',
      }),
      ...(hitTwice ? [hitTwice.text] : []),
    ]
  }
  return (
    <Box
      role="list"
      sx={{
        '& > [role=listitem] + [role=listitem]': { borderTop: hairline },
      }}
    >
      {rows.map(({ key, indices, total }) => {
        const groupParts =
          indices.length > 1 && (parts.get(key)?.length ?? 2) > 1
            ? (parts.get(key) ??
              indices.map((i) => ({
                indices: [i],
                label: undefined as PartLabel | undefined,
              })))
            : undefined
        return (
          <DamageRow
            key={key}
            data={data}
            attack={list[indices[0]]}
            meta={[
              ...(groupParts
                ? [
                    t('teamOpt.rotation.parts', {
                      defaultValue: '{{count}} parts',
                      count: groupParts.length,
                    }),
                  ]
                : []),
              ...hitsText(indices.map((i) => list[i])),
            ].join(' · ')}
            total={total}
            before={beforeOf(indices)}
            share={memberTotal > 0 ? total / memberTotal : 0}
            rotationTime={rotationTime}
          >
            {groupParts
              ? groupParts.map(({ indices: of, label }) => (
                  <Box key={of[0]} sx={{ minWidth: 0 }}>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minWidth: 0,
                        mb: 0.25,
                      }}
                    >
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        {label ? (
                          <PartName
                            part={label}
                            onField={list[of[0]].onField ?? onField}
                          />
                        ) : (
                          <AttackName
                            data={data}
                            path={list[of[0]].path}
                            oneLine
                            playedElement={list[of[0]].element}
                          />
                        )}
                      </Box>
                      <DamageFigure
                        total={totalOf(of)}
                        before={beforeOf(of)}
                        rotationTime={rotationTime}
                        small
                      />
                    </Box>
                    {label && <PartConditions part={label} indent={false} />}
                    {hitRuns(of, true)}
                  </Box>
                ))
              : hitRuns(indices, false)}
            {!!list[indices[0]].reactionContributors && sharedNote}
          </DamageRow>
        )
      })}
      {fromOthers.map(({ key, attacks: of, triggers, damage }) => (
        <DamageRow
          key={`shared:${key}`}
          data={data}
          attack={of[0]}
          meta={[
            t('teamOpt.rotation.triggeredBy', {
              defaultValue: 'Triggered by {{names}}',
              names: triggers
                .map((trigger) => memberName(t, trigger, gender))
                .join(', '),
            }),
            ...hitsText(of),
          ].join(' · ')}
          total={damage}
          before={othersBefore.find((other) => other.key === key)?.damage}
          share={memberTotal > 0 ? damage / memberTotal : 0}
          rotationTime={rotationTime}
        >
          {sharedNote}
        </DamageRow>
      ))}
    </Box>
  )
})

/**
 * An attack (or a group of them) in a card: its name with its damage beside it, its hits and share
 * of the member's damage under it, then a bar of that share in its color; it opens to its hits
 */
function DamageRow({
  data,
  attack,
  meta,
  total,
  before,
  share,
  rotationTime,
  children,
}: {
  data: UIData
  /** Its first attack (a group's share the name) */
  attack: TeamOptAttack
  /** Its parts and hits */
  meta: string
  total: number
  before: number | undefined
  /** Of the member's damage */
  share: number
  rotationTime?: number
  children: ReactNode
}) {
  const info = useAttackInfo(data, attack.path, attack.element)
  // (its own: opening one re-renders it alone)
  const [open, setOpen] = useState(false)
  return (
    <Box role="listitem">
      <ButtonBase
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        sx={(theme) => ({
          width: '100%',
          display: 'grid',
          gridTemplateColumns: '16px minmax(0, 1fr) auto',
          columnGap: 0.75,
          rowGap: 0.25,
          alignItems: 'center',
          textAlign: 'left',
          px: 0.25,
          py: 0.875,
          borderRadius: 1,
          ...quickSx,
          '&:hover': { bgcolor: alpha(theme.palette.text.primary, 0.035) },
          ...focusSx,
        })}
      >
        <ExpandMoreIcon
          aria-hidden
          sx={{
            fontSize: 18,
            ml: -0.25,
            color: 'text.secondary',
            transform: open ? 'none' : 'rotate(-90deg)',
            transition: `transform .18s ${tokens.ease}`,
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
        />
        <Box sx={{ minWidth: 0 }}>
          <AttackName
            data={data}
            path={attack.path}
            oneLine
            wrap
            playedElement={attack.element}
          />
        </Box>
        <DamageFigure
          total={total}
          before={before}
          rotationTime={rotationTime}
        />
        <Typography
          noWrap
          sx={{ gridColumn: 2, ...type.label, ...numSx, fontWeight: 400 }}
        >
          {meta}
        </Typography>
        <Typography
          sx={{
            ...type.label,
            ...numSx,
            fontWeight: 400,
            textAlign: 'right',
          }}
        >
          {formatShare(share)}
        </Typography>
        <Box
          aria-hidden
          sx={(theme) => ({
            gridColumn: '2 / 4',
            height: 3,
            mt: 0.375,
            borderRadius: 1,
            overflow: 'hidden',
            bgcolor: alpha(theme.palette.text.primary, 0.07),
          })}
        >
          <Box
            sx={{
              width: `${Math.min(100, share * 100)}%`,
              height: '100%',
              borderRadius: 'inherit',
              bgcolor: variantColor(info?.element),
              opacity: 0.75,
            }}
          />
        </Box>
      </ButtonBase>
      <Fold in={open} unmountOnExit>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            ml: '11px',
            mb: 1,
            pl: '13px',
            borderLeft: hairline,
          }}
        >
          {children}
        </Box>
      </Fold>
    </Box>
  )
}

/** A share as the cards write it: one decimal under 10% */
const formatShare = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

/** Damage per second (or per rotation), and its change against the equipped build */
function DamageFigure({
  total,
  before,
  rotationTime,
  small = false,
}: {
  total: number
  before: number | undefined
  rotationTime?: number
  /** A part's, under its attack's */
  small?: boolean
}) {
  const { i18n } = useTranslation() // juanlab: the gain in the site's language
  const change =
    before !== undefined && before > 0 ? total / before - 1 : undefined
  return (
    <Typography
      component="span"
      sx={{
        ...numSx,
        fontSize: small ? 12 : 13,
        whiteSpace: 'nowrap',
        flexShrink: 0,
        textAlign: 'right',
      }}
    >
      <Box
        component="span"
        sx={{
          fontWeight: small ? 500 : 650,
          color: small ? 'text.secondary' : 'text.primary',
        }}
      >
        {formatRate(total, rotationTime)}
        {rotationTime ? ' DPS' : ''}
      </Box>
      {change !== undefined && Math.abs(change) >= 0.0005 && (
        <Box
          component="span"
          sx={{
            ml: 0.75,
            fontWeight: 600,
            color: change > 0 ? 'success.main' : 'error.main',
          }}
        >
          {formatGain(change, i18n?.language)}
        </Box>
      )}
    </Typography>
  )
}

/**
 * An attack's hit, with its formula: one line saying its hits per rotation, or one per run of
 * hits that get different buffs; the value is one hit's damage
 */
function HitRuns({
  runs,
  nowRuns,
  hits,
}: {
  runs: readonly TeamOptHit[]
  nowRuns?: readonly TeamOptHit[]
  /** A part's hits per rotation (its attack's row says them otherwise) */
  hits?: number
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        '& > *': { py: '1px !important' },
        '& .MuiTypography-root': { fontSize: 12.5 },
      }}
    >
      {runs.map((run, r) => (
        <NodeFieldDisplay
          // biome-ignore lint/suspicious/noArrayIndexKey: an attack's runs, in order
          key={r}
          calcRes={run.hit}
          compareCalcRes={nowRuns?.[r]?.hit}
          component={Box}
          showZero
          label={
            <Typography
              component="span"
              noWrap
              sx={{ ...type.label, ...numSx, fontWeight: 400 }}
            >
              {runs.length === 1
                ? hits === undefined
                  ? t('teamOpt.result.hitOne', 'Each hit')
                  : t('teamOpt.result.hitEach', {
                      hits: formatHits(hits),
                      defaultValue: 'Each hit · ×{{hits}} per rotation',
                    })
                : run.excluded.length
                  ? t('teamOpt.result.runWithout', {
                      count: run.excluded.length,
                      hits: formatHits(run.hits),
                      defaultValue: '×{{hits}} without {{count}} limited buff',
                    })
                  : t('teamOpt.result.runWith', {
                      hits: formatHits(run.hits),
                      defaultValue: '×{{hits}} with every buff',
                    })}
            </Typography>
          }
        />
      ))}
    </Box>
  )
}
