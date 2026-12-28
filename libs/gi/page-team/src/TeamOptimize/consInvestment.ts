import {
  createInvestmentRun,
  type InvestmentEval,
  type InvestmentPlanProgress,
  type InvestmentState,
  type InvestResult,
  type InvestRotationMeta,
  investmentStateKey,
  type KqmBuild,
  type KqmResult,
  kqmInvestmentConcurrency,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { playedAttackStates } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'

export type {
  InvestmentEval,
  InvestmentPath,
  InvestmentPlan,
  InvestmentPlanProgress,
  InvestmentState,
  InvestResult as ConsPoint,
} from '@genshin-optimizer/engine/optimizers/kqm'
export {
  investmentAllocationCounts,
  investmentAllocations,
  investmentStateKey,
  investmentWeapon,
  kqmInvestmentConcurrency,
  planInvestments,
} from '@genshin-optimizer/engine/optimizers/kqm'

export const FREE_FIVE_STARS = new Set<string>([...allTravelerKeys, 'Aloy'])
export const MAX_CONS = 6

/** A member's limits in the comparison: the highest constellation and refinement pulled for */
export interface InvestmentCap {
  cons?: number
  refinement?: number
}

/**
 * Who the comparison pulls for and how far: each included member with room under its cap, its
 * constellations when it is a 5★ to pull (a 4★ with `with4`), its pull weapon's refinements with
 * `withSig` when it has one (`sigAvailable`)
 */
export function investmentScope({
  keys,
  baseCons,
  baseSig,
  sigAvailable,
  included,
  withSig,
  with4,
  caps = {},
}: {
  keys: CharacterKey[]
  baseCons: number[]
  baseSig: number[]
  sigAvailable: boolean[]
  included: Set<CharacterKey>
  withSig: boolean
  with4: boolean
  caps?: Partial<Record<CharacterKey, InvestmentCap>>
}) {
  const consCap = keys.map((k, i) =>
    FREE_FIVE_STARS.has(k) || (getCharStat(k).rarity === 4 && !with4)
      ? baseCons[i]
      : Math.max(baseCons[i], Math.min(MAX_CONS, caps[k]?.cons ?? MAX_CONS))
  )
  const sigCap = keys.map((k, i) =>
    withSig && sigAvailable[i]
      ? Math.max(baseSig[i], Math.min(5, caps[k]?.refinement ?? 5))
      : baseSig[i]
  )
  const effective = keys.map(
    (k, i) =>
      included.has(k) && (consCap[i] > baseCons[i] || sigCap[i] > baseSig[i])
  )
  const maxCons = keys.map((_, i) => (effective[i] ? consCap[i] : baseCons[i]))
  const maxSig = keys.map((_, i) => (effective[i] ? sigCap[i] : baseSig[i]))
  const totalRoom = keys.reduce(
    (sum, _, i) => sum + maxCons[i] - baseCons[i] + maxSig[i] - baseSig[i],
    0
  )
  return { effective, maxCons, maxSig, totalRoom }
}

export type MemberPoints = Partial<
  Record<CharacterKey, Record<number, { point: InvestResult; text?: string }>>
>
export const dpsOf = (p: Pick<InvestResult, 'team' | 'seconds'>) =>
  p.seconds ? p.team / p.seconds : p.team

/** Assemble the immutable snapshot and rotation once per comparison, including member exports. */
export function startInvestment(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  setup: TeamOpt,
  rotation: InvestRotationMeta,
  result: KqmResult | TeamOptResult,
  mode: 'inventory' | 'kqm',
  /** The 5★ each member's refinements are pulled on, when not its signature */
  pullWeapons?: Partial<Record<CharacterKey, WeaponKey>>
) {
  const common = {
    teamId,
    gender,
    rotation,
    cons: {},
    ...(pullWeapons && Object.keys(pullWeapons).length && { pullWeapons }),
  }
  if (mode === 'inventory') {
    const {
      builds,
      weapons,
      attackStates,
      attacks,
      rotationTime,
      writtenRotation,
    } = result as TeamOptResult
    return createInvestmentRun(database, {
      ...common,
      mode,
      teamOpt: setup,
      result: {
        builds,
        weapons,
        attackStates,
        attacks,
        rotationTime,
        writtenRotation,
      },
    })
  }
  const { played, builds, energyRecharge } = result as KqmResult
  return createInvestmentRun(database, {
    ...common,
    mode,
    played,
    from: builds,
    attackStates: playedAttackStates(played),
    baseEr: Object.fromEntries(
      Object.entries(energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    ),
    // The played attacks also supply setup.attacks in the evaluator.
    setup: played
      ? {
          ...setup,
          attacks: {},
          kqm: setup.kqm && { ...setup.kqm, attacks: undefined },
        }
      : setup,
  })
}

type RotationChoice = {
  text?: string
  isAuto: boolean
  label?: string
  autoCandidates?: string[]
  autoTarget?: { ck: CharacterKey; cons: number }
}

/** A single run owns its seed builds and inherited rotations. Only committed singles
 * may supply either, so a faster worker cannot influence a later result. */
export function comparisonScorer({
  run,
  keys,
  baseCons,
  baseSig,
  baseSeconds,
  cache,
  kqm,
  resolve,
  autoLabel,
  inherit,
}: {
  run: ReturnType<typeof startInvestment>
  keys: CharacterKey[]
  baseCons: number[]
  baseSig: number[]
  baseSeconds?: number
  cache: Map<string, InvestmentEval>
  kqm: boolean
  resolve: (state: InvestmentState) => RotationChoice
  autoLabel: (key: CharacterKey, cons: number) => string
  inherit: (key: CharacterKey, cons: number, text: string) => void
}) {
  const seeds = new Map<number, KqmBuild>()
  const seedKey = (i: number, c: number) => i * 7 + c
  /** The best builds found for each evaluated state (KQM), for a step up from it to start from */
  const found = new Map<
    string,
    { dps: number; builds: Partial<Record<CharacterKey, KqmBuild>> }
  >()
  function onSingle(state: InvestmentState, ev: InvestmentEval) {
    const i = state.cons.findIndex((c, j) => c > baseCons[j])
    if (i < 0) return
    const ck = keys[i]
    const level = state.cons[i]
    const build = ev.point?.builds[ck]
    if (build) seeds.set(seedKey(i, level), build)
    if (ev.point?.autoRotation) inherit(ck, level, ev.point.autoRotation)
  }

  async function evaluate(
    state: InvestmentState,
    /** A state one step below: start from the builds it found */
    from?: InvestmentState,
    detail = false
  ): Promise<InvestmentEval | undefined> {
    const res = resolve(state)
    const cons: Partial<Record<CharacterKey, number>> = {}
    const signatures: Partial<Record<CharacterKey, number>> = {}
    const start: Partial<Record<CharacterKey, KqmBuild>> = {}
    let changes = 0
    for (const [i, ck] of keys.entries()) {
      if (state.cons[i] !== baseCons[i]) {
        cons[ck] = state.cons[i]
        changes++
      }
      if (state.sig[i] > baseSig[i]) {
        signatures[ck] = state.sig[i]
        changes++
      }
    }
    const below = kqm && from ? found.get(investmentStateKey(from)) : undefined
    if (below) Object.assign(start, below.builds)
    else if (kqm && changes > 1) {
      for (const [i, ck] of keys.entries()) {
        if (cons[ck] === undefined) continue
        const seed = seeds.get(seedKey(i, state.cons[i]))
        if (seed) start[ck] = seed
      }
    }
    const key = JSON.stringify([
      investmentStateKey(state),
      res.text,
      res.autoCandidates,
      res.isAuto,
      res.label,
      start,
    ])
    const keep = (ev: InvestmentEval) => {
      const at = investmentStateKey(state)
      if (!ev.builds || (found.get(at)?.dps ?? -1) > ev.dps) return ev
      found.set(at, { dps: ev.dps, builds: ev.builds })
      if (found.size > 512) found.delete(found.keys().next().value!)
      return ev
    }
    const hit = cache.get(key)
    if (
      hit &&
      (!detail || (hit.point && Object.keys(hit.point.members).length))
    )
      return keep(hit)
    const point = await run.evaluate({
      cons,
      signatures: Object.keys(signatures).length ? signatures : undefined,
      start: Object.keys(start).length ? start : undefined,
      text: res.text,
      autoCandidates: res.autoCandidates,
      summaryOnly: !detail,
    })
    if (!point) return undefined
    const auto = point.autoRotation && res.autoTarget
    const ev: InvestmentEval = {
      dps: baseSeconds ? dpsOf(point) : point.team,
      seconds: point.seconds,
      pace: point.pace,
      unmet: point.unmet,
      unmetMembers: point.unmetMembers,
      rotationLabel: auto ? autoLabel(auto.ck, auto.cons) : res.label,
      autoAdapted: !!auto || res.isAuto,
      rotationText: point.autoRotation ?? res.text,
      // Combinations and signature changes never seed a subsequent search.
      point:
        kqm && changes === 1 && Object.keys(cons).length ? point : undefined,
      builds: kqm ? point.builds : undefined,
    }
    cache.set(key, ev)
    if (cache.size > 512) cache.delete(cache.keys().next().value!)
    return keep(ev)
  }
  /** The baseline already has its personal damage. Split the six other levels
   * only where a rotation choice could be inherited by a higher constellation. */
  async function memberPoints(
    member: CharacterKey,
    mayAdapt: (level: number) => boolean,
    isCancelled: () => boolean,
    report: (p: InvestmentPlanProgress) => void
  ) {
    const index = keys.indexOf(member)
    const points: NonNullable<MemberPoints[CharacterKey]> = {}
    const width = kqmInvestmentConcurrency()
    const levels = [0, 1, 2, 3, 4, 5, 6].filter(
      (level) => level !== baseCons[index]
    )
    for (let first = 0; first < levels.length; ) {
      if (isCancelled()) return undefined
      let end = first
      do {
        const level = levels[end++]
        if (level > baseCons[index] && mayAdapt(level)) break
      } while (end < levels.length && end - first < width)
      const results = await Promise.all(
        levels.slice(first, end).map(async (level) => {
          const state = {
            cons: baseCons.map((c, i) => (i === index ? level : c)),
            sig: baseSig,
          }
          return { level, state, ev: await evaluate(state, undefined, true) }
        })
      )
      if (isCancelled()) return undefined
      for (const { level, state, ev } of results) {
        if (!ev?.point) return undefined
        points[level] = { point: ev.point, text: ev.rotationText }
        onSingle(state, ev)
        report({
          phase: 'singles',
          done: ++first,
          total: levels.length,
          memberIndex: index,
          targetCons: level,
        })
      }
    }
    return points
  }
  return { evaluate, onSingle, memberPoints }
}
