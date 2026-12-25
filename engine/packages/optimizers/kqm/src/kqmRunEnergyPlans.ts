import { isFavonius } from '@genshin-optimizer/engine/energy'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import { buildId, optionBuild } from './kqmArtifacts'
import type { Missed } from './kqmRunEnergyMoves'
import { bestMissed } from './kqmRunEnergyMoves'
import type { KqmRunProblems } from './kqmRunProblems'
import { requiredRecharge } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling, SettledTeam } from './kqmRunSettling'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import type { KqmBuild, KqmWeapon } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/** A member's build with a weapon of one kind, and the team's damage with it against now */
interface Option {
  build: KqmBuild
  share: number
  /** With it alone, someone misses a requirement */
  unmet?: boolean
}

interface Plan {
  team: Team
  changed: CharacterKey[]
  /** Its members' shares multiplied: about the damage it can reach against now */
  most: number
  /** One of its changes misses a requirement by itself */
  unmet?: boolean
}

/** What a member's weapon does for the team's Energy */
type Role = 'plain' | 'fav' | 'sac'
const roleOf = (key: WeaponKey): Role =>
  isFavonius(key) ? 'fav' : isSacrificialWeapon(key) ? 'sac' : 'plain'

const sameWeapon = (a: KqmWeapon, b: KqmWeapon) =>
  a.key === b.key && a.refinement === b.refinement

/** How much better than its members' shares a plan can be */
const PLAN_SLACK = 0.06
/** …a settled one with everyone's sets searched again */
const OPENED_SLACK = 0.045
/** …and then with its other weapons or its Favonius holders' CRIT Rate changed */
const CLOSE_SLACK = 0.02
/** The most plans worked out, and of those the most whose sets are searched again */
const PLANS_TRIED = 16
const PLANS_KEPT = 5
/** How much more it can come to with everything the run may use than with the contenders alone */
const IN_FULL_SLACK = 0.01
/** A member's other weapons tried in a plan that moves its Energy Recharge target by this much */
const WEAPONS_TRIED = 4
const ER_MOVED = 3

/**
 * Other ways to share out the team's Energy: which members hold the Favonius and Sacrificial
 * weapons, with everyone's sets chosen for the Energy it gives. A step or a hand-over changes one
 * or two members, and leaves someone short of Energy where three have to change at once.
 */
export function createKqmRunEnergyPlans(
  runSettings: KqmRunSettings,
  { builds, filtersFor, weaponsFor }: KqmRunProblems,
  { effort, rankings, searchArtifacts }: KqmRunSearches,
  {
    settleFavDeficits,
    settleMemberOrSets,
    settleMember,
    teamScore,
    withCritTuned,
  }: Pick<
    KqmRunSettling,
    | 'settleFavDeficits'
    | 'settleMember'
    | 'settleMemberOrSets'
    | 'teamScore'
    | 'withCritTuned'
  >,
  isLost: (ck: CharacterKey, build: KqmBuild, team?: Team) => boolean
) {
  const { optimized } = runSettings
  const members = optimized.map((m) => m.characterKey)

  /** What the plans came to while the run settled, by their weapons */
  const reached = new Map<string, Score>()
  const weaponsOf = (team: Team) =>
    JSON.stringify(members.map((ck) => team[ck]!.weapon))
  const noteReached = ({ team, score }: SettledTeam) => {
    const id = weaponsOf(team)
    const before = reached.get(id)
    if (!before || better(score, before)) reached.set(id, score)
  }
  /** Too far behind then to come out better with everything */
  const isBehind = (team: Team, { total, deficit }: Score) => {
    const before = effort.settling ? undefined : reached.get(weaponsOf(team))
    return (
      !!before &&
      deficit <= DEFICIT_TOL &&
      (before.deficit > DEFICIT_TOL ||
        before.total * (1 + IN_FULL_SLACK) < total)
    )
  }

  /** A member's best build with a weapon of each kind: damage first, Energy is what the plan is for */
  const optionsOf = (ck: CharacterKey, total: number): Option[] => {
    const own = builds[ck]!
    const allowed = weaponsFor(ck, builds)
    const found = new Map<Role, Option>([
      [roleOf(own.weapon.key), { build: own, share: 1 }],
    ])
    for (const o of [...(rankings[ck]?.weapons ?? [])].sort(
      (a, b) => b.total - a.total
    )) {
      if (o.compare || !allowed.some((w) => sameWeapon(w, o.weapon))) continue
      const role = roleOf(o.weapon.key)
      if (found.has(role)) continue
      found.set(role, {
        build: optionBuild(o),
        share: total ? o.total / total : 0,
        unmet: o.unmet,
      })
    }
    return [...found.values()]
  }

  /** The plans that may be better than now, the most promising first */
  const plansFrom = ({ total, deficit }: Score): Plan[] => {
    let plans: Plan[] = [{ team: {}, changed: [], most: 1 }]
    for (const ck of members) {
      const options = optionsOf(ck, total)
      plans = plans.flatMap(({ team, changed, most, unmet }) =>
        options.map((option) => ({
          team: { ...team, [ck]: option.build },
          changed: option.build === builds[ck] ? changed : [...changed, ck],
          most: most * option.share,
          unmet: unmet || option.unmet,
        }))
      )
    }
    return plans
      .filter(
        ({ team, changed, most, unmet }) =>
          // (a member's change alone: the rankings tell whether the others can make up for it)
          (changed.length > 1 || (changed.length === 1 && !unmet)) &&
          // (it lacks Energy already, and nothing in it gives more)
          (!unmet ||
            changed.some((ck) => roleOf(team[ck]!.weapon.key) !== 'plain')) &&
          (deficit > DEFICIT_TOL || most * (1 + PLAN_SLACK) > 1) &&
          // (each one more is a rotation of its own)
          changed.filter((ck) => isSacrificialWeapon(team[ck]!.weapon.key))
            .length < 2
      )
      .sort((a, b) => b.most - a.most)
      .slice(0, PLANS_TRIED)
  }

  /**
   * The team with these builds' weapons, everyone's artifacts searched for the Energy it gives:
   * their sets kept where that meets it, or searched too (`freely`)
   */
  const settlePlan = async (
    plan: Team,
    freely: boolean
  ): Promise<SettledTeam | undefined> => {
    const next: Team = { ...plan }
    // (the ones whose CRIT decides how much Energy there is first)
    const order = [...members].sort(
      (a, b) =>
        Number(isFavonius(next[b]!.weapon.key)) -
        Number(isFavonius(next[a]!.weapon.key))
    )
    let last: CharacterKey | undefined
    for (const ck of order) {
      const settled = freely
        ? await settleMember(ck, next, false)
        : await settleMemberOrSets(ck, next)
      if (!settled) return undefined
      next[ck] = settled.build
      last = ck
    }
    const score = await settleFavDeficits(next, last)
    return score && { team: next, score }
  }

  /**
   * A settled plan with the weapons chosen again that give the team no Energy: they were the best
   * for the Energy there was, and one with Energy Recharge or CRIT may beat them for the plan's.
   * Then everyone's sets beside them.
   */
  const withWeaponsChosen = async (
    plan: SettledTeam
  ): Promise<SettledTeam | undefined> => {
    const next: Team = { ...plan.team }
    const before = filtersFor(builds)
    let changed = false
    for (const ck of members) {
      const own = next[ck]!
      const moved =
        requiredRecharge(filtersFor(next)[ck]) - requiredRecharge(before[ck])
      if (roleOf(own.weapon.key) !== 'plain' || Math.abs(moved) < ER_MOVED)
        continue
      const allowed = weaponsFor(ck, next)
      const others = [...(rankings[ck]?.weapons ?? [])]
        .sort((a, b) => b.total - a.total)
        .filter(
          ({ weapon, compare }) =>
            !compare &&
            roleOf(weapon.key) === 'plain' &&
            !sameWeapon(weapon, own.weapon) &&
            allowed.some((w) => sameWeapon(w, weapon))
        )
        .slice(0, WEAPONS_TRIED)
      let best = await settleMember(ck, next, true)
      for (const { weapon } of others) {
        const [top] = await searchArtifacts(ck, weapon, next, {
          setsList: [own.sets],
          setsKept: 1,
        })
        if (top && (!best || better(top.score, best.score))) best = top
      }
      if (!best || sameWeapon(best.build.weapon, own.weapon)) continue
      next[ck] = best.build
      changed = true
    }
    return changed ? settlePlan(next, true) : undefined
  }

  const missedEnergyPlan = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const found: SettledTeam[] = []
    let best = current
    const plans = plansFrom(current).filter(
      ({ team }) => !isBehind(team, current)
    )
    for (let i = 0; i < plans.length; i += ADOPTION_CONCURRENCY) {
      const reach = current.total * (1 + PLAN_SLACK)
      const next = plans
        .slice(i, i + ADOPTION_CONCURRENCY)
        .filter(
          ({ most }) => best.deficit > DEFICIT_TOL || most * reach >= best.total
        )
      await runSettings.tick()
      for (const settled of await Promise.all(
        next.map(({ team }) => settlePlan(team, false))
      )) {
        if (!settled) continue
        noteReached(settled)
        found.push(settled)
        if (better(settled.score, best)) best = settled.score
      }
    }
    found.sort((a, b) =>
      better(a.score, b.score) ? -1 : better(b.score, a.score) ? 1 : 0
    )
    // (its sets were chosen for the Energy there was: with others a plan can gain several percent)
    const opened = async ({
      team: plan,
    }: SettledTeam): Promise<Missed | undefined> => {
      let settled = await settlePlan(plan, true)
      if (!settled) return undefined
      const take = (next: SettledTeam | undefined) => {
        if (next && better(next.score, settled!.score)) settled = next
      }
      const isClose = ({ score }: SettledTeam) =>
        !better(score, current) &&
        score.total * (1 + CLOSE_SLACK) > current.total
      if (isClose(settled)) take(await withWeaponsChosen(settled))
      if (isClose(settled))
        take(await withCritTuned(settled.team, { freely: true }))
      noteReached({ team: plan, score: settled.score })
      if (!better(settled.score, current)) return undefined
      const { team: next, score } = settled
      const [ck] = members.filter(
        (k) => buildId(next[k]!) !== buildId(builds[k]!)
      )
      if (!ck) return undefined
      const { [ck]: build, ...team } = next
      if (!build || isLost(ck, build, team)) return undefined
      return { ck, build, gain: gainOver(score, current), team }
    }
    return bestMissed(
      await runBounded(
        found
          .filter(
            ({ score }) =>
              score.deficit < current.deficit ||
              score.total * (1 + OPENED_SLACK) > current.total
          )
          .slice(0, PLANS_KEPT)
          .map((plan) => () => opened(plan)),
        ADOPTION_CONCURRENCY
      )
    )
  }

  return { missedEnergyPlan }
}
