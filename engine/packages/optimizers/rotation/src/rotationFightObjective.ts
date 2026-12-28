import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import {
  enemyFight,
  enemyHpOf,
  FIGHT_LIMIT,
} from '@genshin-optimizer/engine/fight'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import type { RotationScore } from './rotationCandidate'

type ByElement = Partial<Record<ElementWithPhyKey, number>>

/** A played rotation in a fight: the DPS its clear time is worth, and the clear time */
export interface FightScore {
  /** The enemy's HP over the seconds to defeat it (a fight it can't clear: below any that does) */
  dps: number
  /** Seconds to defeat it; undefined: not within the fight's limit */
  seconds?: number
}

/**
 * How a played rotation fares against the tab's enemy (`enemyFight`): the team shown for the
 * rotation searched from (`team`: its RES, and its cocoon, Disentangled and opening figures, each
 * element's scaled as its DPS is), with the rotation's own damage by element (its DPS shared as
 * `profile.elements`) and what it does to the enemy (`profile.applications`: its gauge, Electro
 * hits, ward and cycle). Its score is the enemy's HP over its clear time, in the units of its DPS:
 * a faster clear ranks higher. Undefined without the enemy's HP, or for a play not profiled for
 * a fight (`RotationSearchSetup.fight`). `fromStart`: its DPS counts rotations from the fight's
 * start, the first one with no energy among them (no opening of its own before it).
 */
export function fightObjective(
  enemy: FightEnemy,
  team: FightTeam,
  fromStart = false
) {
  const hp = enemyHpOf(enemy)
  if (!hp) return undefined
  const slowest = hp / FIGHT_LIMIT
  return (score: RotationScore): FightScore | undefined => {
    const elements = score.profile?.elements
    const applications = score.profile?.applications
    if (!elements || !applications) return undefined
    const dps: ByElement = Object.fromEntries(
      Object.entries(elements).map(([e, share]) => [
        e,
        score.dps * (share ?? 0),
      ])
    )
    const scaled = (figures: ByElement | undefined): ByElement | undefined =>
      figures &&
      Object.fromEntries(
        Object.entries(figures).map(([e, v]) => {
          const from = team.dps[e as ElementWithPhyKey] ?? 0
          const to = dps[e as ElementWithPhyKey] ?? 0
          return [e, from > 0 ? ((v ?? 0) * to) / from : v]
        })
      )
    // (the damage over time is the shown rotation's: this one's, unknown, is taken as even)
    const { damageTimes: _, opening, ...shown } = team
    const fight = enemyFight(enemy, {
      ...shown,
      dps,
      cocooned: scaled(team.cocooned),
      disentangled: scaled(team.disentangled),
      ...(opening &&
        !fromStart && {
          opening: { ...opening, dps: scaled(opening.dps) ?? {} },
        }),
      gauge: applications.gauge,
      electroHits: applications.electroHits,
      wardSeconds: applications.wardSeconds,
      cycle: applications.cycle,
      firstCycle: applications.firstCycle,
      reactions: applications.reactions,
    })
    const seconds = fight?.seconds
    if (seconds !== undefined && seconds > 0)
      return { dps: hp / seconds, seconds }
    return { dps: (slowest * score.dps) / (score.dps + slowest) }
  }
}
