import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  compareScores,
  DEFICIT_TOL,
  kqmRollCaps,
  kqmRollValue,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import { kqmValues } from './kqmArtifacts'
import { withArtifactStat } from './kqmBuild'
import type { FoundBuild } from './kqmRunSearches'
import { SETTLE_AGAIN } from './kqmSearchSizes'
import type { Problem } from './kqmSpace'
import { better, compile } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

/** `problem` with no less CRIT Rate on `ck`'s artifacts than `crit` */
export function withCrit(
  { spec, paths, members }: Problem,
  ck: CharacterKey,
  crit: number
) {
  const { id: _id, standard, ...formulas } = spec
  const built = withArtifactStat(
    { ...formulas, paths, members },
    ck,
    'critRate_',
    crit
  )
  return built && compile(built, standard ?? 'kqms')
}

/** The CRIT Rate a build's artifacts give */
export const critOf = (build: KqmBuild) => kqmValues(build)['critRate_'] ?? 0

/** `own` with every CRIT Rate its artifacts can have, the least first */
export const critHints = ({ layout: _layout, ...own }: KqmBuild) =>
  (own.mains.circlet === 'critRate_'
    ? (['critRate_', 'critDMG_'] as const)
    : ([own.mains.circlet, 'critRate_'] as const)
  )
    .flatMap((circlet) => {
      const mains = { ...own.mains, circlet }
      const { critRate_: most } = kqmRollCaps(mains, own.standard)
      return Array.from(
        { length: most + 1 },
        (_, critRate_): KqmBuild => ({
          ...own,
          mains,
          rolls: { ...own.rolls, critRate_ },
        })
      )
    })
    .map((hint) => ({ hint, crit: critOf(hint) }))
    .sort((a, b) => a.crit - b.crit)

/**
 * A Favonius holder's builds, judged by the Energy Recharge the team needs with their own CRIT: its
 * particles come from CRIT hits, and a search asks for what the team needs with the CRIT the holder
 * had before (`now`'s). A build with less of it, that leaves someone short, is searched again with
 * no less CRIT than before (then with the least that needs no more Energy Recharge), and with no
 * less than its own at what that asks for; one with more is, where it needs a roll of Energy
 * Recharge less.
 */
export async function underOwnCrit(
  found: readonly FoundBuild[],
  {
    every,
    member,
    now,
    problemOf,
    searchSet,
    keep,
  }: {
    /** All of `found` are for use, not only the best one */
    every: boolean
    member: CharacterKey
    now: KqmBuild
    /** The problem with this build's own CRIT, judged as `found`'s one was */
    problemOf: (found: FoundBuild) => Promise<Problem | undefined>
    searchSet: (
      sets: KqmSets,
      problem: Problem,
      like: FoundBuild
    ) => Promise<FoundBuild | undefined>
    /** A problem made once by its key */
    keep: (
      key: string,
      make: () => Problem | undefined
    ) => Promise<Problem | undefined>
  }
): Promise<FoundBuild[]> {
  const judged = async (of: FoundBuild): Promise<FoundBuild> => {
    const problem = (await problemOf(of)) ?? of.problem
    const { deficit } = scoreOf(problem, kqmValues(of.build))
    return { ...of, problem, score: { ...of.score, deficit } }
  }
  /** The best build with at least this CRIT, at what `problem` asks for with it */
  const withAtLeast = async (
    crit: number,
    problem: Problem,
    like: FoundBuild
  ) => {
    const floored = await keep(`${problem.spec.id}|crit=${crit}`, () =>
      withCrit(problem, member, crit)
    )
    const next = floored && (await searchSet(like.build.sets, floored, like))
    return next && judged({ ...next, problem })
  }
  /** The best build with the least CRIT, over `than`, at which its Energy Recharge is enough */
  const withLeast = async (of: FoundBuild, than: number, like: FoundBuild) => {
    let least: { crit: number; problem: Problem } | undefined
    const most = critOf(of.build)
    for (const { hint, crit } of critHints(of.build).reverse()) {
      if (crit > most - 1e-9) continue
      const problem =
        crit > than + 1e-9 ? await problemOf({ ...of, build: hint }) : undefined
      if (
        !problem ||
        scoreOf(problem, kqmValues(of.build)).deficit > DEFICIT_TOL
      )
        break
      least = { crit, problem }
    }
    return least && withAtLeast(least.crit, least.problem, like)
  }
  const spareEr = ({ build, problem }: FoundBuild) => {
    const { cons } = problem.run(kqmValues(build))
    const i = problem.paths.findIndex(
      (path, j) => path.at(-1) === 'enerRech_' && problem.members[j] === member
    )
    return i < 0 ? 0 : cons[i] - problem.mins[i]
  }
  const check = async (of: FoundBuild): Promise<FoundBuild> => {
    let best = await judged(of)
    if (best.problem.spec.id === of.problem.spec.id) return of
    const take = (next: FoundBuild | undefined) => {
      if (!next || !better(next.score, best.score)) return false
      best = next
      return true
    }
    if (best.score.deficit > DEFICIT_TOL) {
      const own = best
      const less = critOf(own.build)
      if (take(await withAtLeast(critOf(now), of.problem, of)))
        take(await withLeast(best, less, of))
      take(await withAtLeast(less, own.problem, of))
    }
    const roll = kqmRollValue('enerRech_', of.build.standard)
    for (let again = 0; again < SETTLE_AGAIN; again++)
      if (
        best.score.deficit > DEFICIT_TOL ||
        spareEr(best) < roll ||
        !take(await withAtLeast(critOf(best.build), best.problem, of))
      )
        break
    return best
  }
  const byScore = (a: FoundBuild, b: FoundBuild) =>
    compareScores(a.score, b.score)
  if (every) return (await Promise.all(found.map(check))).sort(byScore)
  // (best first: once one holds, those after it are no better)
  const own: FoundBuild[] = []
  let best: FoundBuild | undefined
  for (const [i, of] of found.entries()) {
    if (best && !better(of.score, best.score)) {
      own.push(...found.slice(i))
      break
    }
    const checked = await check(of)
    own.push(checked)
    if (!best || better(checked.score, best.score)) best = checked
  }
  return own.sort(byScore)
}
