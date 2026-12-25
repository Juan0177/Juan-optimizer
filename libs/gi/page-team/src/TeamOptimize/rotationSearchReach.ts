import type {
  ErPrice,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { withFewerBursts } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ErOutOfReach } from './rotationSearchSource'

/** Where no builds had the Energy Recharge a rotation needs, others may need this share of it */
const LESS_ER = 0.9
/** The Energy Recharge everyone has: a rotation that needs no more needs none (%) */
const OWN_ER = 100

/**
 * What a search knows of the Energy Recharge its team's builds can have: a rotation that needs more
 * of a member than any builds had is out of reach, and so are those that need about as much
 */
export function searchReach(
  names: readonly RotationMember[],
  /** Rotations may have fewer Bursts */
  mayEase: boolean
) {
  /** The most a rotation may need of the members who fell short once (%) */
  const limits = new Map<CharacterKey, number>()
  /** The most any builds had */
  const had = new Map<CharacterKey, number>()
  // (a rotation's needs are whole %: builds with 160.7% have the 161% of one that needs 160.6%)
  const most = (k: CharacterKey) =>
    Math.max(
      limits.get(k) ?? Number.POSITIVE_INFINITY,
      Math.round(had.get(k) ?? 0)
    )
  const reach = {
    /** How often builds fell short: what was priced before may be too far since */
    misses: 0,
    /** Builds were found with this much */
    reached(funded: Partial<Record<CharacterKey, number>>) {
      for (const [k, er] of Object.entries(funded) as [CharacterKey, number][])
        had.set(k, Math.max(had.get(k) ?? 0, er))
    },
    /** No builds had what a rotation needs, or not with what else they have to have (`reached` it) */
    missed(short: ErOutOfReach['short']) {
      reach.misses++
      for (const [k, { needs, reached }] of Object.entries(short) as [
        CharacterKey,
        { needs: number; reached: number },
      ][]) {
        const below = Math.round(needs) - 1
        const own = had.get(k) ?? 0
        if (own < needs) had.set(k, Math.min(own, below))
        const limit = Math.min(
          limits.get(k) ?? Number.POSITIVE_INFINITY,
          below,
          Math.max(reached < needs ? reached : 0, needs * LESS_ER)
        )
        limits.set(k, Math.max(OWN_ER, limit))
      }
    },
    /** The members a rotation needs too much of */
    outOfReach: ({ er }: Pick<RotationScore, 'er'>) =>
      [...limits.keys()].filter((k) => (er[k] ?? 0) > most(k)),
    /** What Energy Recharge costs builds, up to the most a rotation may need */
    priced: (prices: Partial<Record<CharacterKey, ErPrice>>) =>
      Object.fromEntries(
        (Object.entries(prices) as [CharacterKey, ErPrice][]).map(
          ([k, price]) => [
            k,
            limits.has(k)
              ? {
                  ...price,
                  cap: Math.min(price.cap ?? Number.POSITIVE_INFINITY, most(k)),
                }
              : price,
          ]
        )
      ) as Partial<Record<CharacterKey, ErPrice>>,
    /** A rotation with fewer Bursts of members short of Energy, if it may have them and has any */
    eased(text: string, members: readonly CharacterKey[]): string | undefined {
      const steps =
        mayEase &&
        !!members.length &&
        withFewerBursts(rotationWords(text, names), members)
      return steps ? wordsRotationText(steps) : undefined
    },
  }
  return reach
}
