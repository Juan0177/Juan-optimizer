import { notEmpty } from '@genshin-optimizer/common/util'
import { CUTTING_SET } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, SetNum } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import { yieldBetweenSteps } from './pageTurns'
import { fourPieceSet, wearableSets } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import type { TeamOptEvaluation } from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import { beatOf, copyState, type TeamState } from './teamState'
import type { TeamSteps } from './teamSteps'

/**
 * Who wears which of the sets that change how the rotation plays (a cut Skill cooldown, a dash to a
 * shard); '': none of them
 */
export type SetsWorn = Partial<Record<CharacterKey, string>>

/** Choices whose first look is this much below the best team are not searched */
const WITHIN = 0.05
/** The choices searched from one team, the likeliest first */
const MOST = 3

const more = (rule: readonly SetNum[] | undefined, added: readonly SetNum[]) =>
  [...new Set([...(rule ?? []), ...added])].sort()

/**
 * A member's set rules for builds with 4 pieces of `set` (''): with 4 of none of `asked`. The
 * member's own rules stay.
 */
export function rulesWearing(
  rules: ArtSetExclusion,
  set: string,
  asked: Iterable<string>
): ArtSetExclusion {
  const next: Partial<Record<string, SetNum[]>> = { ...rules }
  if (!set) for (const key of asked) next[key] = more(next[key], [4])
  else {
    for (const key of allArtifactSetKeys)
      next[key] = more(next[key], key === set ? [2] : [2, 4])
    next['rainbow'] = more(next['rainbow'], [2, 4])
  }
  return next as ArtSetExclusion
}

/**
 * The sets that change how the rotation plays are chosen before the pieces: each search keeps to one
 * choice of who wears them, so every build it weighs is weighed on the rotation it gives.
 */
export function createSetChoices(
  setup: TeamSetup,
  { assign, worsened }: TeamSteps,
  {
    isCancelled,
    rotationForWeapons,
    search,
  }: Pick<OptimizeTeamRequest, 'rotationForWeapons'> & {
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    /** The best team found from this one, which it is a team of the choice in use of */
    search: (from: TeamState) => Promise<TeamState | undefined>
  }
) {
  const {
    artsIn,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    poolOf,
    problemIn,
    settledIn,
    solve,
    useContext,
    useSets,
    weaponsIn,
  } = setup
  const memberOf = new Map(order.map((m) => [m.characterKey, m]))
  // (with the members' own rules: read before a choice adds its own)
  const wearable = new Map(
    order.map((m) => [
      m.characterKey,
      new Set(
        wearableSets(
          poolOf(m),
          optConfigs[m.characterKey]?.artSetExclusion ?? {}
        )
      ),
    ])
  )
  /** The sets asked about so far, of those the member can wear */
  const asked = new Map<CharacterKey, Set<string>>()
  const noteAsked = (s: TeamState) => {
    for (const { member, set } of rotationForWeapons?.setsAsked?.(
      weaponsIn(s),
      s
    ) ?? []) {
      if (!wearable.get(member)?.has(set)) continue
      asked.set(member, (asked.get(member) ?? new Set()).add(set))
    }
  }
  const wornIn = (
    s: TeamState,
    counts: (set: string) => boolean = () => true
  ): SetsWorn =>
    Object.fromEntries(
      [...asked].flatMap(([key, sets]) => {
        const known = [...sets].filter(counts)
        if (!known.length) return []
        const set = fourPieceSet(artsIn(s, key))
        return [[key, set && known.includes(set) ? set : '']]
      })
    )
  const nameOf = (worn: SetsWorn) => JSON.stringify(Object.entries(worn).sort())
  const use = (worn: SetsWorn) => useSets(worn, asked)

  /** The choices one change away from `worn`: a set put on, taken off, or worn by another member */
  const near = (worn: SetsWorn): SetsWorn[] =>
    [...asked].flatMap(([key, sets]) => {
      const own = worn[key] ?? ''
      const changes: SetsWorn[] = []
      for (const set of ['', ...sets]) {
        if (set === own) continue
        changes.push({ ...worn, [key]: set })
        if (!set) continue
        for (const [other, has] of Object.entries(worn))
          if (other !== key && has === set)
            changes.push({ ...worn, [other]: '', [key]: set })
      }
      return changes
    })

  /** `s` with the builds this choice asks for, each member's best beside the others as they are */
  const firstLook = async (s: TeamState, worn: SetsWorn) => {
    const next = copyState(s)
    const now = wornIn(s)
    const changed = Object.entries(worn)
      .filter(([key, set]) => (now[key as CharacterKey] ?? '') !== set)
      .sort(([, a], [, b]) => Number(!!a) - Number(!!b))
    for (const [key] of changed) {
      const member = memberOf.get(key as CharacterKey)
      if (!member) return undefined
      const { characterKey } = member
      if (isCancelled()) throw new TeamOptCancelled()
      await yieldBetweenSteps()
      useContext(next)
      const problem = problemIn(next, characterKey)
      if (!problem) return undefined
      const taken = new Set(
        members
          .filter((m) => m !== member)
          .flatMap((m) => Object.values(next.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      // (what the teammates hold too, where the rest makes no such build: they get others after it)
      const kept = new Set(
        members
          .filter((m) => m !== member && !memberOf.has(m.characterKey))
          .flatMap((m) => Object.values(next.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      let found: Awaited<ReturnType<typeof solve>>
      for (const out of [taken, kept]) {
        found = await solve({
          characterKey,
          arts: poolOf(member, out),
          objective: problem.objective,
          constraints: problem.constraints,
          exclusion: optConfigs[characterKey]!.artSetExclusion,
          mainStatAssumptionLevel,
        })
        if (isCancelled()) throw new TeamOptCancelled()
        if (found) break
      }
      if (!found) return undefined
      assign(next, member, found.artifactIds)
    }
    return next
  }

  const unmetOf = ({ unmet }: TeamOptEvaluation) =>
    order.reduce((n, m) => n + (unmet[m.characterKey]?.length ?? 0), 0)

  return {
    /** Keeps to the cut cooldowns of the builds the run starts from */
    start(s: TeamState) {
      noteAsked(s)
      if (asked.size) use(wornIn(s, (set) => set === CUTTING_SET))
    },
    /** The best team of the other choices, from `s`, the best one so far */
    async tryOthers(s: TeamState): Promise<TeamState> {
      let best = s
      const tried = new Set<string>()
      for (;;) {
        noteAsked(best)
        if (!asked.size) return best
        const worn = wornIn(best)
        tried.add(nameOf(worn))
        const now = settledIn(best)
        if (!now) return best
        const looks: { worn: SetsWorn; from: TeamState; total: number }[] = []
        for (const choice of near(worn)) {
          if (tried.has(nameOf(choice))) continue
          use(choice)
          const from = await firstLook(best, choice)
          const total = from && settledIn(from)?.total
          if (from && total !== undefined)
            looks.push({ worn: choice, from, total })
        }
        looks.sort((a, b) => b.total - a.total)
        const least = now.total - Math.abs(now.total) * WITHIN
        let better: TeamState | undefined
        let floor = now
        for (const { worn, from, total } of looks.slice(0, MOST)) {
          if (total < least && !unmetOf(now)) break
          tried.add(nameOf(worn))
          use(worn)
          const found = await search(from)
          const score = found && settledIn(found)
          if (!found || !score || worsened(floor, score)) continue
          if (
            unmetOf(score) < unmetOf(floor) ||
            score.total > beatOf(floor.total)
          ) {
            better = copyState(found)
            floor = score
          }
        }
        if (!better) return best
        best = better
      }
    },
  }
}
