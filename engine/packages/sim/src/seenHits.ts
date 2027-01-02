import type { TeamOptAttack } from '@genshin-optimizer/gi/db'

/** What a Lunar reaction's hit counts as in Columbina's Lunar Domain: a 33% chance of another */
export const LUNAR_DOMAIN_HITS = 1.33

const REPEATED: readonly (string | undefined)[] = [
  'lunarcharged',
  'lunarcrystallize',
]

const isLunarDomain = (ref: { owner: string; path: readonly string[] }) =>
  ref.owner === 'Columbina' && ref.path[1] === 'burstDomain'

/**
 * The hits of a played attack one sees in a rotation: `hits` without the second ones a Lunar
 * reaction's only may have. `isOnByDefault`: the Lunar Domain where the attack does not say
 */
export function seenHits(
  {
    path: [kind, reaction],
    hits,
    states,
    limits,
    reactionContributors,
  }: TeamOptAttack,
  isOnByDefault = false
) {
  if (
    kind !== 'reaction' ||
    !REPEATED.includes(reaction) ||
    !reactionContributors
  )
    return hits
  const own = states?.find(isLunarDomain)
  const isOn = own
    ? own.value === 'on'
    : isOnByDefault && !limits?.some(isLunarDomain)
  return isOn ? hits / LUNAR_DOMAIN_HITS : hits
}
