import { isFavonius } from '@genshin-optimizer/engine/energy'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import { buildId } from './kqmArtifacts'
import type { KqmRunEnergyMoves, Missed } from './kqmRunEnergyMoves'
import { bestMissed } from './kqmRunEnergyMoves'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import type { KqmBuild, KqmWeapon } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/** A member's build with a weapon of one kind, and the team's damage with it against now */
interface Option {
  build: KqmBuild
  share: number
}

interface Plan {
  team: Team
  changed: CharacterKey[]
  /** Its members' shares multiplied: about the damage it can reach against now */
  most: number
}

/** What a member's weapon does for the team's Energy */
type Role = 'plain' | 'fav' | 'sac'
const roleOf = (key: WeaponKey): Role =>
  isFavonius(key) ? 'fav' : isSacrificialWeapon(key) ? 'sac' : 'plain'

const sameWeapon = (a: KqmWeapon, b: KqmWeapon) =>
  a.key === b.key && a.refinement === b.refinement

/** How much better than its members' shares a plan of several changes can be */
const PLAN_SLACK = 0.08
/** The most plans worked out, and of those the most whose sets are searched again */
const PLANS_TRIED = 16
const PLANS_KEPT = 3

/**
 * Other ways to share out the team's Energy: which members hold the Favonius and Sacrificial
 * weapons. A step or a hand-over changes one or two members, and leaves someone short of Energy
 * where three have to change at once.
 */
export function createKqmRunEnergyPlans(
  runSettings: KqmRunSettings,
  { builds, weaponsFor }: KqmRunProblems,
  { rankings }: KqmRunSearches,
  {
    settleFavDeficits,
    settleMemberOrSets,
    settleMember,
    teamScore,
  }: Pick<
    KqmRunEnergyMoves,
    'settleFavDeficits' | 'settleMember' | 'settleMemberOrSets' | 'teamScore'
  >,
  isLost: (ck: CharacterKey, build: KqmBuild, team?: Team) => boolean
) {
  const { optimized } = runSettings
  const members = optimized.map((m) => m.characterKey)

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
      const { weapon, sets, mains, rolls, standard, layout } = o
      found.set(role, {
        build: {
          weapon,
          sets,
          mains,
          rolls,
          ...(standard && { standard }),
          ...(layout && { layout }),
        },
        share: total ? o.total / total : 0,
      })
    }
    return [...found.values()]
  }

  /** The plans that may be better than now, the most promising first */
  const plansFrom = ({ total, deficit }: Score): Plan[] => {
    let plans: Plan[] = [{ team: {}, changed: [], most: 1 }]
    for (const ck of members) {
      const options = optionsOf(ck, total)
      plans = plans.flatMap(({ team, changed, most }) =>
        options.map(({ build, share }) => ({
          team: { ...team, [ck]: build },
          changed: build === builds[ck] ? changed : [...changed, ck],
          most: most * share,
        }))
      )
    }
    return plans
      .filter(
        ({ team, changed, most }) =>
          changed.length > 1 &&
          (deficit > DEFICIT_TOL || most * (1 + PLAN_SLACK) > 1) &&
          // (each one more is a rotation of its own)
          changed.filter((ck) => isSacrificialWeapon(team[ck]!.weapon.key))
            .length < 2
      )
      .sort((a, b) => b.most - a.most)
      .slice(0, PLANS_TRIED)
  }

  /** The team with these builds' weapons, everyone's artifacts searched for the Energy it gives */
  const settlePlan = async (plan: Team, freely: boolean) => {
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
        ? await settleMember(
            ck,
            next,
            sameWeapon(next[ck]!.weapon, builds[ck]!.weapon)
          )
        : await settleMemberOrSets(ck, next)
      if (!settled) return undefined
      next[ck] = settled.build
      last = ck
    }
    const score = await settleFavDeficits(next, last)
    return score && { next, score }
  }

  const missedEnergyPlan = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const found: { next: Team; score: Score }[] = []
    let best = current
    for (const { team, most } of plansFrom(current)) {
      if (
        best.deficit <= DEFICIT_TOL &&
        most * (1 + PLAN_SLACK) * current.total < best.total
      )
        break
      await runSettings.tick()
      const settled = await settlePlan(team, false)
      if (!settled) continue
      found.push(settled)
      if (better(settled.score, best)) best = settled.score
    }
    found.sort((a, b) =>
      better(a.score, b.score) ? -1 : better(b.score, a.score) ? 1 : 0
    )
    const missed: (Missed | undefined)[] = []
    for (const { next } of found.slice(0, PLANS_KEPT)) {
      const settled = await settlePlan(next, true)
      if (!settled || !better(settled.score, current)) continue
      const team: Team = {}
      const [ck] = members.filter(
        (k) => buildId(settled.next[k]!) !== buildId(builds[k]!)
      )
      if (!ck) continue
      for (const k of members) if (k !== ck) team[k] = settled.next[k]
      if (isLost(ck, settled.next[ck]!, team)) continue
      missed.push({
        ck,
        build: settled.next[ck]!,
        gain: gainOver(settled.score, current),
        team,
      })
    }
    return bestMissed(missed)
  }

  return { missedEnergyPlan }
}
