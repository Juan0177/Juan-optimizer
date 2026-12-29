import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationScore } from './rotationCandidate'
import type { ErPrice } from './rotationSearchEr'
import { ER_EXACT, erCaps, erCostOf } from './rotationSearchEr'

/** What a player pays for a rotation, as a share of its DPS: each visit more than one a member… */
const VISIT = 0.0015
/** …and each word */
const WORD = 0.0002
/** A need no build reaches costs this share of the DPS, and this much more for each % it is over */
const SHORT = 0.01
const SHORT_BY = 0.003
/** A need may be this far over what the builds have where their most is unknown (%) */
const SLACK = 20

/** What a rotation is worth to a search */
export interface RotationWorth {
  /** Its DPS with builds that fund its Energy needs, a little less for each visit and word */
  of: (score: RotationScore, steps: readonly RotationWordStep[]) => number
  /** …without what its visits and words cost */
  dps: (score: RotationScore) => number
  /** The members whose need no build reaches, and what that costs: a share of the DPS, near 0 */
  short: (score: RotationScore) => Partial<Record<CharacterKey, number>>
  /** The DPS a rotation has to have to be worth `value`, if it needs no Energy Recharge at all */
  least: (value: number) => number
  /** The most Energy Recharge a member's builds are taken to reach (%) */
  most: (characterKey: CharacterKey) => number
}

/**
 * What rotations are worth against `base`, a played one whose builds `prices` are of. A need past
 * what builds reach is a rotation still to be mended, not one to throw away: it costs more the
 * further it is off. `needs`: needs a rotation may have whatever its builds reach (a written one's
 * own)
 */
export function rotationWorth(
  base: RotationScore,
  {
    prices = {},
    funded = {},
    needs = {},
  }: {
    prices?: Partial<Record<CharacterKey, ErPrice>>
    funded?: Partial<Record<CharacterKey, number>>
    needs?: Partial<Record<CharacterKey, number>>
  }
): RotationWorth {
  const cost = erCostOf(prices)
  const caps = erCaps(prices)
  const paid = cost(base, base)
  const most = (k: CharacterKey) =>
    Math.max(
      needs[k] ?? 0,
      caps[k] ?? Math.max(funded[k] ?? 0, Math.max(needs[k] ?? 0, 100) + SLACK)
    )
  const short: RotationWorth['short'] = (score) => {
    const out: Partial<Record<CharacterKey, number>> = {}
    for (const [k, need] of Object.entries(score.er) as [
      CharacterKey,
      number,
    ][]) {
      const over = need - most(k)
      if (over > ER_EXACT) out[k] = SHORT + SHORT_BY * over
    }
    return out
  }
  const dps = (score: RotationScore) => {
    const missing = Object.values(short(score)).reduce((sum, s) => sum + s, 0)
    return (
      Math.max(0, (score.objective ?? score.dps) + paid - cost(score, base)) *
      Math.exp(-missing)
    )
  }
  return {
    short,
    dps,
    least: (value) => value - paid,
    most,
    of: (score, steps) => dps(score) * (1 - playedSize(steps)),
  }
}

/** What a rotation's visits and words cost its player, a share of its DPS */
function playedSize(steps: readonly RotationWordStep[]) {
  const played = steps.filter((s) => s.words.length)
  const members = new Set(played.map((s) => s.characterKey)).size
  return (
    VISIT * (played.length - members) +
    WORD * played.reduce((sum, s) => sum + s.words.length, 0)
  )
}
