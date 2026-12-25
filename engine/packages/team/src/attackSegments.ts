import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { buffContextKey } from './data'
import type { BuffRef } from './members'

/** A run of an attack's hits that all get the same buffs */
export interface AttackSegment {
  hits: number
  /** Buffs that are off for these hits */
  excluded: readonly BuffRef[]
}

type Limits = NonNullable<TeamOptAttack['limits']>
/** By limits that turn their buffs off for every hit: those buffs (many attacks have one list) */
const turnedOff = new WeakMap<Limits, readonly BuffRef[] | null>()
function offFor(limits: Limits) {
  let off = turnedOff.get(limits)
  if (off === undefined) {
    off = limits.every(({ hits }) => hits <= 0)
      ? limits.map(({ owner, path }) => ({ owner, path }))
      : null
    turnedOff.set(limits, off)
  }
  return off
}

/**
 * An attack's hits, split by the buffs they get. A limited buff covers the attack's first hits
 * (Shenhe's quills are used by the first hits that come, a buff that runs out covers the
 * earliest ones); a limit of 0 hits turns the buff off for the whole attack.
 */
export function attackSegments(
  attack: Pick<TeamOptAttack, 'hits' | 'limits'>
): AttackSegment[] {
  const total = attack.hits
  if (!(total > 0)) return []
  const off = attack.limits && offFor(attack.limits)
  if (off) return [{ hits: total, excluded: off }]
  const limits = (attack.limits ?? []).map(({ owner, path, hits }) => ({
    ref: { owner, path },
    hits: Math.max(0, Math.min(total, hits)),
  }))
  const breaks = [...new Set([0, total, ...limits.map(({ hits }) => hits)])]
    .filter((x) => x <= total)
    .sort((a, b) => a - b)
  const segments: AttackSegment[] = []
  for (let i = 0; i + 1 < breaks.length; i++) {
    const start = breaks[i],
      end = breaks[i + 1]
    segments.push({
      hits: end - start,
      excluded: limits
        .filter(({ hits }) => hits <= start)
        .map(({ ref }) => ref),
    })
  }
  return segments
}

/** A group of hits: the buffs that are off, and the ones in another state */
export const groupKey = (
  excluded: readonly BuffRef[],
  states: readonly (BuffRef & { value: string })[]
) => buffContextKey({ excluded, states })
