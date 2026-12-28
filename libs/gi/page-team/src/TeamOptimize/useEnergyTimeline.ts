import {
  calculateEnergyRecharge,
  energyMethod,
  timedEnergyStatus,
} from '@genshin-optimizer/engine/energy'
import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import { previewEnergy } from '@genshin-optimizer/engine/optimizers/team'
import { keptRotations, lastRotation } from '@genshin-optimizer/engine/sim'
import type {
  EnergyReplay,
  TeamDataOverrides,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'
import {
  getTeamDataWith,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { basicStats } from '@genshin-optimizer/gi/ui'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { DraftEnergy } from './draftEnergy'

const shownKey = 'timeline_energy'
const shownListeners = new Set<() => void>()
let shownNow: boolean | undefined
const readShown = () => {
  if (shownNow === undefined)
    try {
      shownNow = localStorage.getItem(shownKey) !== 'off'
    } catch {
      shownNow = true
    }
  return shownNow
}

/**
 * Whether the timelines show each member's Energy (when they can): on until turned off, kept on
 * this device, the same for every timeline. A change re-renders them in a transition: the
 * timelines' work never holds up the click (the toggle shows it at once on its own).
 */
export function useEnergyShown() {
  const [shown, setLocal] = useState(readShown)
  useEffect(() => {
    const listener = () => startTransition(() => setLocal(readShown()))
    shownListeners.add(listener)
    return () => {
      shownListeners.delete(listener)
    }
  }, [])
  const setShown = useCallback((next: boolean) => {
    shownNow = next
    try {
      if (next) localStorage.removeItem(shownKey)
      else localStorage.setItem(shownKey, 'off')
    } catch {
      // (kept for this visit only)
    }
    for (const listener of shownListeners) listener()
  }, [])
  return [shown, setShown] as const
}

/**
 * The timeline's Energy: the play with its Bursts waiting for it, the ER each member had (×100%)
 * and the ER (%) the calculator finds enough for its counted rotations, with these weapons
 */
export type TimelineEnergy = EnergyReplay & {
  er: Partial<Record<CharacterKey, number>>
  need: Partial<Record<CharacterKey, number>>
  /** Team optimize's writer: the members it gears play at the ER they need (`erAtNeed`) */
  atNeed?: boolean
}

/**
 * Team optimize's writer: each member the run gears plays at the ER the calculator needs, at least
 * (what the run gives it), not short of it on today's build; kept and TC members on their own
 */
export function erAtNeed(
  er: Partial<Record<CharacterKey, number>>,
  need: Partial<Record<CharacterKey, number>>,
  fixed: ReadonlySet<CharacterKey>
): Partial<Record<CharacterKey, number>> {
  return Object.fromEntries(
    Object.entries(er).map(([k, value]) => {
      const key = k as CharacterKey
      const floor = fixed.has(key) ? undefined : need[key]
      return [
        key,
        floor === undefined ? value : Math.max(value ?? 1, floor / 100),
      ]
    })
  )
}

/**
 * Why the tab's ER calculator, on its timed method, takes the rotation average for these members
 * (a source typed by hand, an optional Burst's cadence not set): no timed Energy to show against
 * its Min ER. Undefined: it times the rotation, or it isn't on the timed method.
 */
export function energyUntimed(
  settings: TeamOptEnergyCalculator | undefined,
  members: readonly CharacterKey[]
) {
  if (!settings || energyMethod(settings) !== 'timed') return undefined
  const status = timedEnergyStatus(members, settings)
  return status === 'ready' ? undefined : status
}

function neededEr({
  args,
  settings,
}: {
  args: WrittenOptions
  settings: Parameters<typeof calculateEnergyRecharge>[1]
}) {
  const { members, gear } = args.team
  const held = members.filter((k) => gear[k]?.weapon)
  return calculateEnergyRecharge(
    members,
    settings,
    Object.fromEntries(held.map((k) => [k, gear[k]!.weapon as WeaponKey])),
    Object.fromEntries(held.map((k) => [k, gear[k]!.refinement ?? 1]))
  ).targets
}

/**
 * Each member's ER (×100%) as its build has it: the members' own (Team optimize), or the shown KQM
 * result's (`overrides`); on the KQM tab before a result, its Min ER
 */
function useBuildEr(
  teamId: string,
  enabled: boolean,
  members: readonly CharacterKey[] | undefined,
  kqm: TeamOptKqm | undefined,
  overrides: TeamDataOverrides | undefined,
  /** The KQM tab's Min ER for a draft (its own Automatic ER) */
  minEr: Partial<Record<CharacterKey, number>> | undefined
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const teamOpt = useTeam(teamId, (team) => team?.teamOpt)
  const level = teamOpt?.assumeMaxMain ? 20 : 0
  const bonusStats = teamOpt?.bonusStats
  const extraBuffsOff = teamOpt?.extraBuffsOff
  const [er, setEr] = useState<Partial<Record<CharacterKey, number>>>()
  // Without a build, the current calculator already has the targets. Reading them in a
  // delayed effect would replay a new cadence once at the previous cadence's ER.
  const targetsOnly = !!kqm && !overrides
  const targets = minEr ?? kqm?.energyRecharge
  useEffect(() => {
    if (!enabled || targetsOnly) return undefined
    const timer = setTimeout(() => {
      const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
      const extra = teamOptExtraBuffs({ bonusStats, extraBuffsOff }, keys)
      const data = getTeamDataWith(database, teamId, {
        ...overrides,
        mainStatAssumptionLevel: level,
        bonusStats: overrides?.bonusStats ?? extra.bonusStats,
        ownBonusStats: overrides?.ownBonusStats ?? extra.ownBonusStats,
      })
      const active = keys.find((k) => data?.[k])
      if (!data || !active) return
      const ui = uiDataForTeam(
        { [active]: data[active], ...data },
        gender,
        active
      )
      startTransition(() =>
        setEr(
          Object.fromEntries(
            keys.flatMap((k) => {
              const target = ui[k]?.target
              const value = target
                ? basicStats(target).find(([key]) => key === 'enerRech_')?.[1]
                    .value
                : undefined
              return typeof value === 'number' ? [[k, value]] : []
            })
          )
        )
      )
    }, 60)
    return () => clearTimeout(timer)
  }, [
    enabled,
    database,
    teamId,
    gender,
    targetsOnly,
    overrides,
    level,
    bonusStats,
    extraBuffsOff,
  ])
  if (enabled && targetsOnly && members)
    return Object.fromEntries(
      members.map((k) => [k, (targets?.[k] ?? 100) / 100])
    )
  return enabled ? er : undefined
}

/**
 * A timeline with each member's Energy, when the tab's ER calculator times the rotation (its
 * timed method, `available`) and it is shown (`useEnergyShown`): the rotation replayed from the
 * fight's start at each build's ER, each Burst short of Energy waiting for it
 * (`replayWithEnergy`), in a task of its own after the timeline's play. `energy` is undefined
 * until it is ready.
 */
export function useEnergyTimeline(
  teamId: string,
  args: WrittenOptions | undefined,
  {
    primed,
    kqm,
    overrides,
    shown,
    draft,
    need,
  }: {
    primed: boolean
    kqm: TeamOptKqm | undefined
    overrides: TeamDataOverrides | undefined
    shown: boolean
    /**
     * A shown KQM result's own ER minimums (its run's, Favonius counted from its builds' CRIT):
     * each build is checked against them, as its cards are; absent: the calculator's targets
     */
    need?: Partial<Record<CharacterKey, number>>
    /**
     * The writer's draft: its own Automatic ER, worked out (`useDraftEnergy`), or not yet
     * ('stale': no Energy shown, the tab's is another rotation's); absent: the tab's saved one
     */
    draft?: DraftEnergy | 'stale'
  }
) {
  const team = useTeam(teamId)
  const settings =
    draft === 'stale'
      ? undefined
      : (draft?.calculator ??
        (kqm ? kqm.energyCalculator : team?.teamOpt?.energyCalculator))
  const timed = !!settings && energyMethod(settings) === 'timed'
  const untimed = args ? energyUntimed(settings, args.team.members) : undefined
  const replays = timed && !untimed
  // (once shown, its ER and replay kept while hidden: shown again, it is there at once)
  const [wanted, setWanted] = useState(shown)
  if (shown && !wanted) setWanted(true)
  const buildEr = useBuildEr(
    teamId,
    primed && replays && wanted && !!args,
    args?.team.members,
    kqm,
    overrides,
    draft === 'stale' ? undefined : draft?.minEr
  )
  const database = useDatabase()
  const atNeed = !kqm && !overrides
  const fixed = useMemo(() => {
    if (!atNeed || !team) return undefined
    const keep = team.teamOpt?.keep ?? []
    return new Set(
      teamOptMembers(database, teamId)
        .filter((m) => m.isTc || keep.includes(m.characterKey))
        .map((m) => m.characterKey)
    )
  }, [atNeed, database, teamId, team])
  const er = useMemo(
    () =>
      buildEr && fixed && replays && settings && args
        ? erAtNeed(buildEr, neededEr({ args, settings }), fixed)
        : buildEr,
    [buildEr, fixed, replays, settings, args]
  )
  const empty = startsWithoutEnergy(kqm?.enemy ?? team)
  const erKey = JSON.stringify(er ?? null)
  // (the ER as values: a new object with the same figures plays nothing again)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `erKey` stands for `er`
  const inputs = useMemo(
    () =>
      replays && wanted && settings && er && args
        ? { args, settings, er, empty, atNeed: !!fixed }
        : undefined,
    [replays, wanted, settings, erKey, args, empty, fixed]
  )
  const [replay, setReplay] = useState<{
    inputs: typeof inputs
    energy?: TimelineEnergy
  }>()
  const played = !!inputs && replay?.inputs === inputs
  useEffect(() => {
    if (!inputs || !shown || played) return undefined
    let cancelled = false
    const id = setTimeout(() => {
      void previewEnergy(
        inputs.args,
        { settings: inputs.settings, er: inputs.er, empty: inputs.empty },
        () => cancelled
      )
        .catch(() => undefined)
        .then((played) => {
          if (cancelled) return
          startTransition(() =>
            setReplay({
              inputs,
              energy: played && {
                ...played,
                er: inputs.er,
                need: neededEr(inputs),
                ...(inputs.atNeed && { atNeed: true }),
              },
            })
          )
        })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [inputs, shown, played])
  const energy = shown && played ? replay?.energy : undefined
  const judged = useMemo(
    () => (energy && need ? { ...energy, need } : energy),
    [energy, need]
  )
  return {
    available: timed,
    untimed,
    energy: judged,
    pending: !!inputs && shown && !played,
  }
}

/**
 * The energy play as a timeline shows it: its last rotation, or every one played (`whole`), or
 * from the first counted one for a rotation counted from the start (`repeating` off)
 */
export function energyShownSim(
  energy: TimelineEnergy | undefined,
  repeating: boolean,
  whole: boolean
) {
  const sim = energy?.played.sim
  if (!sim) return undefined
  if (!repeating) return keptRotations(sim, 0)
  return whole ? sim : lastRotation(sim)
}
