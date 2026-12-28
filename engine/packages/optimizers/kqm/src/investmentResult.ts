import type { RotationPace } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmBuild } from './kqmTypes'

export interface InvestResult {
  team: number
  members: Partial<Record<CharacterKey, number>>
  seconds?: number
  pace?: RotationPace
  builds: Partial<Record<CharacterKey, KqmBuild>>
  unmet?: boolean
  /** Who misses a requirement (ER or another stat target) */
  unmetMembers?: CharacterKey[]
  autoRotation?: string
}

/**
 * Whether an auto-adapted rotation's result is adopted over the best so far: it meets the
 * requirements the best misses, or meets them as well and has 0.2% more DPS
 */
export function beatsInvestResult(candidate: InvestResult, best: InvestResult) {
  if (candidate.unmet && !best.unmet) return false
  if (!candidate.unmet && best.unmet) return true
  if (!candidate.seconds || !best.seconds)
    return candidate.team > best.team * 1.002
  return candidate.team / candidate.seconds > (best.team / best.seconds) * 1.002
}
