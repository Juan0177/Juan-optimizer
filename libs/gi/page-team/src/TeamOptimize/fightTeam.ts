import type { DamageTimes, FightTeam } from '@genshin-optimizer/engine/fight'
import { resMultiplier } from '@genshin-optimizer/engine/fight'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { firstRotations, partyHasAccord } from '@genshin-optimizer/engine/sim'
import type {
  BonusStats,
  FightApplications,
  PlayedAttacks,
  PlayedHits,
  TeamDataOverrides,
  TeamOptMember,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  applicationsOf,
  cycleOf,
  PARTY_HEALERS,
  partyShield,
  playedHits,
  simulateWrittenAsync,
  stellarAttack,
  teamOptMembers,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  ElementWithPhyKey,
  GenderKey,
} from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOptAttack,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { input } from '@genshin-optimizer/gi/wr'
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { attackElement } from './attackElement'
import { useMemberNames, useSimTeam } from './rotationReplay'
import {
  rotationIdOf,
  useAppliedRotation,
  useRotationSettings,
} from './rotationStore'

// juanlab: the parts of the hooks below that need no page (find the best teams times its bosses)
export type ApplicationsArgs = Pick<
  WrittenOptions,
  | 'kqm'
  | 'text'
  | 'opener'
  | 'timing'
  | 'frameData'
  | 'team'
  | 'names'
  | 'members'
  | 'database'
  | 'teamId'
  | 'gender'
  // (builds that are not the members' own: their stats, and the switches their damage is worked
  // out with, so that the first rotation's attacks carry what differs from those)
  | 'calculation'
  | 'buildConditionals'
  | 'burstEvery'
>

/**
 * `useRotationApplications` outside a page: the rotation played at its steady pace and, after
 * `pause`, its first one from no energy. Nothing to play, or cancelled: undefined. Throws when it
 * cannot be played. juanlab, `stygian` (the Stygian Onslaught page only): the first rotation from no
 * Energy loses a written opener's Bursts too (`stygianOpening`), and its own Swirls count against
 * the Glacial Wolf's ward (`FightCycle.opening`); 'asWritten': its opener's are played, only those
 * that take no Energy are there. `late`: members with no Energy for their Burst in
 * the second rotation either: the opening is then both
 */
export async function playedApplications(
  args: ApplicationsArgs,
  isCancelled: () => boolean,
  pause?: () => Promise<void>,
  stygian: boolean | 'asWritten' = false,
  late: readonly CharacterKey[] = []
): Promise<FightApplications | undefined> {
  const stygianOpening = stygian === true
  const played = await simulateWrittenAsync(
    {
      ...args,
      stygianOpening,
      openerWarning: (warning) => warning,
      // (applications only: a few samples are enough)
      samples: 4,
    },
    isCancelled
  )
  if (isCancelled()) return undefined
  const sim = played?.sim
  if (!sim || sim.frames <= 0) return undefined
  // (a Burst every Nth rotation: what is applied over all those counted, not the last alone)
  const all = (args.burstEvery && played.counted?.sim) || sim
  const base: FightApplications = {
    ...applicationsOf(all.hits, all.frames, all.start, all),
    played: {
      seconds: sim.frames / 60,
      hits: playedHits(sim.hits, sim.start, sim.frames),
    },
  }
  await pause?.()
  if (isCancelled()) return undefined
  const opening = await simulateWrittenAsync(
    {
      ...args,
      openerWarning: (warning) => warning,
      samples: 4,
      repeats: 1,
      keep: 'all',
      ...(late.length
        ? {
            // (the first rotation, a written opener or not, and the next one without theirs)
            timing: { ...args.timing, rotations: 2, countOpener: true },
            zeroEnergy: true,
            burstEvery: {
              ...args.burstEvery,
              ...Object.fromEntries(late.map((k) => [k, 2])),
            },
          }
        : {
            timing: { ...args.timing, rotations: 0 },
            startingEmpty: 'first' as const,
          }),
      stygianOpening,
    },
    isCancelled
  )
  if (isCancelled()) return undefined
  // (counted from the first rotation: one at its steady pace too, for what follows that one)
  const steady =
    firstRotations(args.timing) !== undefined
      ? await simulateWrittenAsync(
          {
            ...args,
            timing: { ...args.timing, rotations: 0 },
            openerWarning: (warning) => warning,
            samples: 4,
            stygianOpening,
          },
          isCancelled
        )
      : undefined
  if (isCancelled()) return undefined
  const steadyPart: Pick<FightApplications, 'steady'> =
    steady?.sim && steady.sim.frames > 0
      ? {
          steady: {
            attacks: steady.attacks,
            seconds: writtenSeconds(steady) ?? steady.sim.frames / 60,
            hits: playedHits(
              steady.sim.hits,
              steady.sim.start,
              steady.sim.frames
            ),
          },
        }
      : {}
  const span = opening?.sim && opening.sim.start + opening.sim.frames
  if (!opening?.sim || !opening.attacks || !span || span <= 0)
    return { ...base, ...steadyPart }
  const { cycle } = applicationsOf(opening.sim.hits, span, 0, opening.sim)
  // (the first rotation from no Energy as played, nothing left over from one before)
  const empty = cycleOf(opening.sim.hits, span, 0, opening.sim, true)
  return {
    ...base,
    ...steadyPart,
    ...(empty && { firstCycle: { ...base.firstCycle, empty } }),
    ...(!!stygian &&
      base.cycle &&
      cycle && {
        cycle: {
          ...base.cycle,
          opening: { seconds: cycle.seconds, swirls: cycle.swirls },
        },
      }),
    opening: {
      attacks: opening.attacks,
      seconds: span / 60,
      hits: playedHits(opening.sim.hits, 0, span),
    },
  }
}

/**
 * The team's written rotation, played: the gauge units it applies per second, by element (its hits
 * that apply their element through their ICD, as the reactions count them), and its Electro hits
 * by kind. No written rotation (or `enabled` off): undefined.
 */
export function useRotationApplications(
  teamId: string,
  members: TeamOptMember[],
  enabled: boolean,
  kqm?: TeamOptKqm,
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>,
  /**
   * juanlab: what the KQM builds' damage is worked out with, for the first rotation's attacks to
   * carry what differs from it (one object while the builds stay)
   */
  kqmOverrides?: TeamDataOverrides
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (the tab's own rotation: Team optimize's, or KQM's)
  const rid = rotationIdOf(teamId, kqm)
  const applied = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  const team = useSimTeam(members, kqm, kqmBuilds)
  const names = useMemberNames(members)
  const isKqm = !!kqm
  const rosterKey = members
    .map((m) => `${m.characterKey}:${m.teamCharId}`)
    .join(',')
  const teamConditional = database.teams.get(teamId)?.conditional
  const condsSig = useMemo(
    () =>
      JSON.stringify([
        teamConditional,
        members.map((m) => database.teamChars.get(m.teamCharId)?.conditional),
      ]),
    [teamConditional, members, database]
  )
  const inputsRef = useRef({ team, names, members, timing, frameData })
  inputsRef.current = { team, names, members, timing, frameData }
  const simKey = useMemo(
    () =>
      enabled && applied.trim()
        ? JSON.stringify([
            isKqm,
            applied,
            opener,
            timing,
            frameData,
            team,
            names,
            rosterKey,
            condsSig,
            teamId,
            gender,
          ])
        : '',
    [
      enabled,
      isKqm,
      applied,
      opener,
      timing,
      frameData,
      team,
      names,
      rosterKey,
      condsSig,
      teamId,
      gender,
    ]
  )
  // (played asynchronously after paint so clicks and build saves never stall on rotation replays)
  const [applications, setApplications] = useState<
    FightApplications | undefined
  >()
  useEffect(() => {
    if (!simKey) {
      setApplications(undefined)
      return undefined
    }
    let cancelled = false
    let nextTimer: ReturnType<typeof setTimeout> | undefined
    const timer = setTimeout(() => {
      if (cancelled) return
      const {
        team: activeTeam,
        names: activeNames,
        members: activeMembers,
        timing: activeTiming,
        frameData: activeFrameData,
      } = inputsRef.current
      void (async () => {
        try {
          const next = await playedApplications(
            {
              kqm: isKqm,
              text: applied,
              opener,
              timing: activeTiming,
              frameData: activeFrameData,
              team: activeTeam,
              names: activeNames,
              members: activeMembers,
              database,
              teamId,
              gender,
              calculation: kqmOverrides,
              buildConditionals: kqmOverrides,
            },
            () => cancelled,
            () =>
              new Promise<void>((resolve) => {
                nextTimer = setTimeout(resolve, 0)
              })
          )
          if (cancelled) return
          startTransition(() => setApplications(next))
        } catch (e) {
          // (a rotation that cannot be played: no applications counted)
          if (process.env['NODE_ENV'] === 'development')
            console.warn('[fight] rotation applications', e)
          if (!cancelled) startTransition(() => setApplications(undefined))
        }
      })()
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
      if (nextTimer !== undefined) clearTimeout(nextTimer)
    }
  }, [simKey, isKqm, applied, opener, database, teamId, gender, kqmOverrides])
  return simKey ? applications : undefined
}

/**
 * The RES (a fraction) whose damage goes up by `ratio` when every RES is `RES_PROBE` lower: the
 * game's RES multiplier solved on a fine grid, from the enemy's own RES (`from`) down (shred only
 * lowers it; above 75% the multiplier bends back, so the nearest match wins)
 */
export function resFromRatio(ratio: number, from = 0.75) {
  let best = from
  let gap = Number.POSITIVE_INFINITY
  for (let r = from; r >= from - 3; r -= 0.0005) {
    const g = Math.abs(resMultiplier(r - RES_PROBE) / resMultiplier(r) - ratio)
    if (g < gap - 1e-9) {
      gap = g
      best = r
    }
  }
  return Math.round(best * 1000) / 1000
}

/** An evaluation's damage per second, by element (each attack's element from the members' data) */
function dpsByElement(
  members: CharacterKey[],
  evaluation: TeamOptEvaluation,
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  teamData: TeamData,
  rotationTime: number
) {
  const dps: Partial<Record<ElementWithPhyKey, number>> = {}
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const value = damage[i] ?? 0
      if (value <= 0) return
      const element = attackElement(teamData, ck, attack) as ElementWithPhyKey
      dps[element] = (dps[element] ?? 0) + value / rotationTime
    })
  }
  return dps
}

/**
 * The team in a fight, from an evaluation of its rotation: its DPS by element (each attack's
 * element from the members' data), the enemy's RES it was computed at, before and after the
 * team's shred, and its element applications (the written rotation's; without one, its Electro
 * hits estimated from the attacks entered). With `cocoon` (the same evaluation in the Moongecko's
 * Radiant Cocoon and Disentangled, `useCocoonEvaluations`): its DPS in them too.
 */
export function fightTeamOf({
  members,
  evaluation,
  attacks,
  teamData,
  rotationTime,
  enemyOverride,
  dataEnemy = enemyOverride,
  applications,
  cocoon,
}: {
  members: CharacterKey[]
  evaluation: TeamOptEvaluation | undefined
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  teamData: TeamData | undefined
  rotationTime: number | undefined
  enemyOverride: Partial<Record<string, number>>
  /**
   * The enemy `teamData` was computed against, when another (the KQM tab's own): its RES after the
   * team's shred is moved by the difference
   */
  dataEnemy?: Partial<Record<string, number>>
  applications?: FightApplications
  cocoon?: CocoonEvaluations
}): FightTeam | undefined {
  if (!evaluation || !rotationTime || !teamData) return undefined
  const shown = dpsByElement(
    members,
    evaluation,
    attacks,
    teamData,
    rotationTime
  )
  const base =
    cocoon?.base &&
    dpsByElement(members, cocoon.base, attacks, teamData, rotationTime)
  /**
   * Another play's DPS: each element's as its evaluation changes it from the rotation's own (the
   * damage shown may be a run's, found with its own settings)
   */
  const playedDps = (
    played: PlayedAttacks | undefined,
    of: TeamOptEvaluation | undefined
  ): Partial<Record<ElementWithPhyKey, number>> | undefined => {
    if (!played || !of || !base) return undefined
    const own = dpsByElement(
      members,
      of,
      played.attacks,
      teamData,
      played.seconds
    )
    return Object.fromEntries(
      allElementWithPhyKeys.map((el) => {
        const from = base[el] ?? 0
        const to = own[el] ?? 0
        return [el, from > 0 ? ((shown[el] ?? 0) * to) / from : to]
      })
    )
  }
  // the first rotation from no energy, then (counted from the start, the damage shown has that one
  // in it) the steady pace's
  const open = applications?.opening
  const opening = playedDps(open, cocoon?.opening)
  const steady = opening && playedDps(applications?.steady, cocoon?.steady)
  const dps = steady ?? shown
  // (its Electro hits per rotation, Stellar Glimmer DMG and the others; its Stellar Glimmer DMG)
  let stellarHits = 0
  let electroHits = 0
  let stellarDamage = 0
  let damageTotal = 0
  let cryoHits = 0
  // (its damaging hits by kind: the Chimeric Shellspinner's Rage)
  const damagingHits = { cryoStellar: 0, cryo: 0, other: 0 }
  // (no written rotation: every 3rd hit of an element applying 1U)
  const hitsByElement: Partial<Record<ElementWithPhyKey, number>> = {}
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const element = attackElement(teamData, ck, attack) as ElementWithPhyKey
      const stellar = stellarAttack(ck, attack)
      if (element === 'cryo') cryoHits += attack.hits
      if (element !== 'physical')
        hitsByElement[element] = (hitsByElement[element] ?? 0) + attack.hits
      if (element === 'electro') {
        if (stellar) stellarHits += attack.hits
        else electroHits += attack.hits
      }
      const value = damage[i] ?? 0
      if (value <= 0) return
      damagingHits[
        element !== 'cryo' ? 'other' : stellar ? 'cryoStellar' : 'cryo'
      ] += attack.hits
      damageTotal += value
      if (stellar) stellarDamage += value
    })
  }
  const baseRes = Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const v = enemyOverride[`${e}_enemyRes_`] ?? 10
      return [e, v === Number.MAX_VALUE ? Number.POSITIVE_INFINITY : v / 100]
    })
  ) as Record<ElementWithPhyKey, number>
  // the RES after the team's shred: one member's (the enemy's debuffs are the team's); with the
  // RES probe, each element's as the rotation's damage shows it (its buffs' shred included)
  const data = members.map((ck) => teamData[ck]?.target).find((d) => d)
  const probe =
    cocoon?.base &&
    cocoon.shifted &&
    dpsByElement(members, cocoon.shifted, attacks, teamData, rotationTime)
  const probeBase =
    probe &&
    dpsByElement(members, cocoon!.base!, attacks, teamData, rotationTime)
  const effRes = Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const from = probeBase?.[e] ?? 0
      const to = probe?.[e] ?? 0
      if (from > 0 && to > 0 && Number.isFinite(baseRes[e]))
        return [e, resFromRatio(to / from, baseRes[e])]
      const v = data?.get(input.total[`${e}_enemyRes_`]).value
      const dataBase = (dataEnemy[`${e}_enemyRes_`] ?? 10) / 100
      return [
        e,
        typeof v === 'number' && Number.isFinite(v) && Number.isFinite(dataBase)
          ? v + (baseRes[e] - dataBase)
          : baseRes[e],
      ]
    })
  ) as Record<ElementWithPhyKey, number>
  // its DPS in the cocoon and Disentangled: each element's, as their evaluation changes it from
  // the same one without them
  const variant = (e: TeamOptEvaluation | undefined) => {
    if (!e || !base) return undefined
    const changed = dpsByElement(members, e, attacks, teamData, rotationTime)
    return Object.fromEntries(
      Object.entries(dps).map(([el, v]) => {
        const from = base[el as ElementWithPhyKey] ?? 0
        const to = changed[el as ElementWithPhyKey] ?? 0
        return [el, from > 0 ? (v * to) / from : v]
      })
    ) as Partial<Record<ElementWithPhyKey, number>>
  }
  const cocooned = variant(cocoon?.cocooned)
  const disentangled = variant(cocoon?.disentangled)
  const after = steady && applications?.steady
  const rotationTimes = after
    ? damageTimesOf(members, cocoon?.steady, after.attacks, {
        seconds: after.seconds,
        hits: after.hits ?? [],
      })
    : damageTimesOf(members, evaluation, attacks, applications?.played)
  const openingTimes =
    open?.hits &&
    damageTimesOf(members, cocoon?.opening, open.attacks, {
      seconds: open.seconds,
      hits: open.hits,
    })
  return {
    dps,
    baseRes,
    effRes,
    stellarShare: damageTotal > 0 ? stellarDamage / damageTotal : 0,
    hitRates: {
      cryoStellar: damagingHits.cryoStellar / rotationTime,
      cryo: damagingHits.cryo / rotationTime,
      other: damagingHits.other / rotationTime,
    },
    ...(applications
      ? {
          gauge: applications.gauge,
          electroHits: applications.electroHits,
          wardSeconds: applications.wardSeconds,
          ...(applications.cycle ? { cycle: applications.cycle } : {}),
          ...(applications.firstCycle
            ? { firstCycle: applications.firstCycle }
            : {}),
          ...(applications.reactions
            ? { reactions: applications.reactions }
            : {}),
        }
      : {
          cryoRate: cryoHits / rotationTime,
          estimatedGauge: Object.fromEntries(
            Object.entries(hitsByElement).map(([e, n]) => [
              e,
              (n ?? 0) / 3 / rotationTime,
            ])
          ) as Partial<Record<ElementWithPhyKey, number>>,
          // (no written rotation: every 3rd other hit applying 1U, as the standard ICD lets it)
          electroHits: {
            stellar: stellarHits / rotationTime,
            units: electroHits / 3 / rotationTime,
            plain: (electroHits * 2) / 3 / rotationTime,
            estimated: true,
          },
        }),
    ...(cocooned ? { cocooned } : {}),
    ...(disentangled ? { disentangled } : {}),
    ...(opening && open
      ? { opening: { dps: opening, seconds: open.seconds } }
      : {}),
    ...(rotationTimes
      ? {
          damageTimes: {
            rotation: rotationTimes,
            ...(openingTimes ? { opening: openingTimes } : {}),
          },
        }
      : {}),
    healer: members.some((ck) => PARTY_HEALERS.has(ck)),
    shielder: partyShield(members),
    accord: partyHasAccord(members),
  }
}

/**
 * A played rotation's damage over its time: each attack's damage shared among its hits (by sheet
 * node, weighted), the rest (no hit of its node played) spread over the rotation
 */
function damageTimesOf(
  members: CharacterKey[],
  evaluation: TeamOptEvaluation | undefined,
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  played: PlayedHits | undefined
): DamageTimes | undefined {
  if (!evaluation || !played?.hits.length || !(played.seconds > 0))
    return undefined
  const keyOf = (ck: CharacterKey, path: readonly string[]) =>
    `${ck}|${path.join('.')}`
  const damageOf = new Map<string, number>()
  let total = 0
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const value = damage[i] ?? 0
      if (!(value > 0)) return
      total += value
      const key = keyOf(ck, attack.path)
      damageOf.set(key, (damageOf.get(key) ?? 0) + value)
    })
  }
  const weightOf = new Map<string, number>()
  for (const hit of played.hits) {
    const key = keyOf(hit.characterKey, hit.path)
    if (damageOf.has(key))
      weightOf.set(key, (weightOf.get(key) ?? 0) + hit.weight)
  }
  const hits: [number, number][] = []
  let timed = 0
  for (const hit of played.hits) {
    const key = keyOf(hit.characterKey, hit.path)
    const weight = weightOf.get(key)
    if (!weight) continue
    const value = (damageOf.get(key)! * hit.weight) / weight
    hits.push([hit.t, value])
    timed += value
  }
  return {
    seconds: played.seconds,
    hits: hits.sort((a, b) => a[0] - b[0]),
    spread: Math.max(0, total - timed) / played.seconds,
  }
}

/** Radiant Cocoon's stats on a member (percent points): −100% CRIT Rate, −50% DMG Bonus */
export const COCOON_BONUS: BonusStats = { critRate_: -100, all_dmg_: -50 }
/** Disentangled's: +15% CRIT Rate, +50% DMG Bonus */
export const DISENTANGLED_BONUS: BonusStats = { critRate_: 15, all_dmg_: 50 }

/**
 * The rotation's damage in the Moongecko's Radiant Cocoon, and with Disentangled, and the same
 * evaluation without them
 */
export interface CocoonEvaluations {
  base?: TeamOptEvaluation
  cocooned?: TeamOptEvaluation
  disentangled?: TeamOptEvaluation
  /** The first rotation from no energy (`FightApplications.opening`'s attacks) */
  opening?: TeamOptEvaluation
  /** What follows it, where the damage shown has it in it (`FightApplications.steady`'s) */
  steady?: TeamOptEvaluation
  /**
   * The rotation against every RES `RES_PROBE` lower: what each element's RES really is under
   * the rotation's own shred (its buffs, not the members' resting stats)
   */
  shifted?: TeamOptEvaluation
}

/** How far the RES probe lowers every RES (a fraction) */
export const RES_PROBE = 0.6
type EvaluationSettings = Parameters<typeof evaluateTeamRotation>[3]

type EvaluationOptions = {
  /** The Moongecko's cocoon and Disentangled too (another boss: the opening only) */
  cocoon?: boolean
  /** The first rotation from no energy: its attacks */
  opening?: Partial<Record<CharacterKey, TeamOptAttack[]>>
  /** …and those of the rotations after it (`FightApplications.steady`) */
  steady?: Partial<Record<CharacterKey, TeamOptAttack[]>>
}

/**
 * The evaluations of `useCocoonEvaluations`, one a step (a full evaluation of the team each):
 * `value` holds them all once every step has run, in order
 */
export function fightEvaluationSteps(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: EvaluationSettings,
  { cocoon = true, opening, steady }: EvaluationOptions = {}
): { value: CocoonEvaluations; steps: (() => void)[] } {
  // (every RES `RES_PROBE` lower than the enemy's: the evaluation's own, else the team's)
  const shiftedEnemy = () => {
    const enemy =
      (settings as { enemy?: Partial<Record<string, number>> }).enemy ??
      database.teams.get(teamId)?.enemyOverride ??
      {}
    return Object.fromEntries(
      allElementWithPhyKeys.map((e) => {
        const v = enemy[`${e}_enemyRes_`] ?? 10
        return [
          `${e}_enemyRes_`,
          v === Number.MAX_VALUE ? v : v - RES_PROBE * 100,
        ]
      })
    )
  }
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const withBonus = (
    bonus?: BonusStats,
    attacks: EvaluationSettings['attacks'] = settings.attacks,
    enemyOverride?: Partial<Record<string, number>>
  ) =>
    evaluateTeamRotation(database, teamId, gender, {
      ...settings,
      attacks,
      ...(enemyOverride ? { enemyOverride } : {}),
      bonusStats: Object.fromEntries(
        members.map((ck) => [
          ck,
          addBonusStats(settings.bonusStats?.[ck], bonus),
        ])
      ),
    })
  const value: CocoonEvaluations = {}
  const steps: Array<() => void> = [
    () => {
      value.base = withBonus()
    },
    ...(cocoon
      ? [
          () => {
            value.cocooned = withBonus(COCOON_BONUS)
          },
          () => {
            value.disentangled = withBonus(DISENTANGLED_BONUS)
          },
        ]
      : []),
    ...(opening
      ? [
          () => {
            value.opening = withBonus(undefined, opening)
          },
        ]
      : []),
    ...(opening && steady
      ? [
          () => {
            value.steady = withBonus(undefined, steady)
          },
        ]
      : []),
    () => {
      value.shifted = withBonus(undefined, undefined, shiftedEnemy())
    },
  ]
  return { value, steps }
}

/** Every evaluation of `fightEvaluationSteps` at once */
export function fightEvaluations(
  ...args: Parameters<typeof fightEvaluationSteps>
): CocoonEvaluations {
  const { value, steps } = fightEvaluationSteps(...args)
  for (const step of steps) step()
  return value
}

/**
 * The rotation's damage with the Moongecko's Radiant Cocoon on every member, and with Disentangled:
 * the evaluation the damage shown comes from (`settings`), their stats added to each member's.
 * `settings` undefined (another enemy): none. Computed after a pause (a team's formulas take a
 * moment).
 */
export function useCocoonEvaluations(
  teamId: string,
  settings: EvaluationSettings | undefined,
  { cocoon = true, opening, steady }: EvaluationOptions = {}
): CocoonEvaluations | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const deferred = useDeferredValue(settings)
  const [out, setOut] = useState<{
    settings: EvaluationSettings
    value: CocoonEvaluations
  }>()
  useEffect(() => {
    if (!deferred) return undefined
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (fn: () => void, ms: number) => {
      timer = setTimeout(() => {
        if (!cancelled) fn()
      }, ms)
    }
    // Yield between evaluations so up to six full team-rotation runs never freeze the main thread.
    schedule(() => {
      try {
        const { value, steps } = fightEvaluationSteps(
          database,
          teamId,
          gender,
          deferred,
          { cocoon, opening, steady }
        )
        let idx = 0
        const runNext = () => {
          if (cancelled) return
          try {
            steps[idx++]?.()
            if (idx < steps.length) schedule(runNext, 0)
            else startTransition(() => setOut({ settings: deferred, value }))
          } catch (e) {
            if (process.env['NODE_ENV'] === 'development')
              console.warn('[fight] cocoon evaluations', e)
          }
        }
        runNext()
      } catch (e) {
        if (process.env['NODE_ENV'] === 'development')
          console.warn('[fight] cocoon evaluations', e)
      }
    }, 150)
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [database, teamId, gender, deferred, cocoon, opening, steady])
  // (only for the settings asked: an older team's stay out)
  return settings && out?.settings === settings ? out.value : undefined
}
