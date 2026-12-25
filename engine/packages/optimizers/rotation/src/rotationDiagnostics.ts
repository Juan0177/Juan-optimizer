import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { RotationScore } from './rotationCandidate'
import type { ErPrice } from './rotationSearchEr'
import { erNeedCost } from './rotationSearchEr'

/** A wait a search tries to fill or move: at least this long a rotation, seconds */
const STALL_SECONDS = 0.5
/** A Burst a search tries every 2nd rotation or leaves out: at most this share of the team's damage */
const COSTLY_BURST_SHARE = 0.04
/** …and taking at least this long a rotation, seconds */
const COSTLY_BURST_SECONDS = 1.2
/** A member whose particles mostly go to another: catching less than this share (%) of them */
const FUNNEL_SHARE = 50
/** An Energy Recharge need a search tries to lower: costing at least this share of the DPS */
const COSTLY_NEED_SHARE = 0.02

/** What holds a played rotation back, as its profile shows it: what a search tries first */
export interface RotationDiagnostics {
  /** Who deals the team's damage: the biggest share, then the most field time */
  carry?: CharacterKey
  /** Waits of half a second or more, the longest first: who, the action (none: a swap), seconds */
  stalls: { characterKey: CharacterKey; action?: string; seconds: number }[]
  /**
   * Members whose Energy Recharge need costs their builds damage (`erNeedCost`) or, unpriced, is
   * over what their build has (`funded`), the costliest first, with the members whose particles
   * mostly go elsewhere (their own element first)
   */
  bottlenecks: {
    characterKey: CharacterKey
    cost: number
    batteries: CharacterKey[]
    /** Most of its own particles land while another member is on the field */
    missesOwn: boolean
  }[]
  /** Bursts that take time for little damage of their own: seconds a rotation, damage share */
  costlyBursts: {
    characterKey: CharacterKey
    seconds: number
    damage: number
  }[]
  /** Members by their longest buff, longest first, the carry last */
  buffOrder: CharacterKey[]
}

/** The diagnostics of a played rotation (`RotationScore.profile`); none without a profile */
export function rotationDiagnostics(
  score: RotationScore,
  {
    funded = {},
    prices = {},
  }: {
    funded?: Partial<Record<CharacterKey, number>>
    prices?: Partial<Record<CharacterKey, ErPrice>>
  } = {}
): RotationDiagnostics | undefined {
  const { profile } = score
  if (!profile) return undefined
  const members = Object.keys(profile.field) as CharacterKey[]
  const [carry] = [...members].sort(
    (a, b) =>
      (profile.damage[b] ?? 0) - (profile.damage[a] ?? 0) ||
      (profile.field[b] ?? 0) - (profile.field[a] ?? 0)
  )
  const stalls = (score.waits ?? [])
    .filter((w) => w.seconds >= STALL_SECONDS)
    .map(({ label, seconds }) => {
      // (`<member> <action>`, or `swap <member>`)
      const [first, ...rest] = label.split(' ')
      return first === 'swap'
        ? { characterKey: rest[0] as CharacterKey, seconds }
        : {
            characterKey: first as CharacterKey,
            action: rest.join(' '),
            seconds,
          }
    })
    .sort((a, b) => b.seconds - a.seconds)
  const bottlenecks = (Object.entries(score.er) as [CharacterKey, number][])
    .map(([characterKey, need]) => {
      const price = prices[characterKey]
      return {
        characterKey,
        cost: price
          ? erNeedCost(price, need) / Math.max(score.dps, 1)
          : need > (funded[characterKey] ?? 100)
            ? 1
            : 0,
        batteries: batteriesOf(characterKey, members, profile.catches),
        missesOwn:
          profile.catches[characterKey] !== undefined &&
          (profile.catches[characterKey]![characterKey] ?? 0) < FUNNEL_SHARE,
      }
    })
    .filter(
      (b) => b.cost >= COSTLY_NEED_SHARE && (b.batteries.length || b.missesOwn)
    )
    .sort((a, b) => b.cost - a.cost)
  const costlyBursts = (
    Object.entries(profile.bursts) as [
      CharacterKey,
      { seconds: number; damage: number },
    ][]
  )
    .filter(
      ([k, b]) =>
        k !== carry &&
        b.damage < COSTLY_BURST_SHARE &&
        b.seconds >= COSTLY_BURST_SECONDS
    )
    .map(([characterKey, b]) => ({ characterKey, ...b }))
    .sort((a, b) => b.seconds - a.seconds)
  const buffOrder = members
    .filter((k) => k !== carry)
    .sort((a, b) => (profile.buffs[b] ?? 0) - (profile.buffs[a] ?? 0))
  return {
    carry,
    stalls,
    bottlenecks,
    costlyBursts,
    buffOrder: carry ? [...buffOrder, carry] : buffOrder,
  }
}

/**
 * The members whose Skill particles `characterKey` could catch more of: those it catches less than
 * half of, its own element first
 */
function batteriesOf(
  characterKey: CharacterKey,
  members: readonly CharacterKey[],
  catches: NonNullable<RotationScore['profile']>['catches']
) {
  const element = getCharEle(characterKey)
  return members
    .filter(
      (k) =>
        k !== characterKey &&
        catches[k] !== undefined &&
        (catches[k]![characterKey] ?? 0) < FUNNEL_SHARE
    )
    .sort(
      (a, b) =>
        Number(getCharEle(b) === element) - Number(getCharEle(a) === element)
    )
}
