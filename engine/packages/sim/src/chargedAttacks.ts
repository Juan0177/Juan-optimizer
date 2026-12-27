import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { RotationAction } from './parse'
import { plainPlaces, plainRotationText } from './parse'
import type { SimLive } from './simTimeline'
import type { KitModel, SimContext } from './types'

/**
 * What a Charged Attack has to follow: a Normal Attack whose string goes on (`open`: not its last hit,
 * nor a special attack on the button), any Normal Attack (`normal`), or nothing
 */
export type ChargeFollows = 'open' | 'normal' | 'nothing'

/** A kit's part of the Charged Attack rule (`KitModel`) */
export interface ChargeRule<S> {
  /** What its Charged Attack follows (unset: `open` for sword and polearm users, else `nothing`) */
  chargeFollows?: ChargeFollows
  /** Whether it follows nothing in the member's current state (Valeriy with 40 Impact Momentum) */
  chargesFreely?(ctx: SimContext, state: S): boolean
  /** Whether a walk goes straight into one now (Hu Tao, 7.4: a moment after her N2, N3 or N4) */
  chargesFromWalk?(ctx: SimContext, state: S): boolean
  /** One that doesn't follow what it has to is left out (unset: said, and played all the same) */
  dropsUnledCharge?: true
  /** Whether it goes off as the button is let go, once charged (unset: for bow users) */
  chargeLetGo?(state: S, action: RotationAction): boolean
}

/**
 * What a kit's Charged Attack has to follow, a state of its own aside (`chargesFreely`): holding the
 * attack button starts a sword or polearm user's Normal Attack first (gcsim's NextQueueItemIsValid)
 */
export const chargeFollows = (
  kit: Pick<KitModel, 'characterKey' | 'chargeFollows'>
): ChargeFollows =>
  kit.chargeFollows ??
  (['sword', 'polearm'].includes(getCharStat(kit.characterKey).weaponType)
    ? 'open'
    : 'nothing')

/** The Normal Attack string is over: after a swap, a walk or any action but a Normal Attack */
export function endString(live: SimLive) {
  live.normalCounter = 0
  live.stanceCounter = 0
  live.normalBefore = undefined
}

/** A Charged Attack played without the Normal Attack it has to follow */
export interface UnledCharge {
  /** What `warnings` says about it */
  warning: string
  /** Where it is written (`RotationAction.at`), in the opener's own text with `opener` */
  at?: number
  opener?: true
  /** The rotation it was played in (-1: an opener before the loops) */
  rotation: number
}

/** `action` as an `UnledCharge` when it is one, asked just before it is played (`r`: the rotation) */
export function unledCharge(
  kit: KitModel,
  ctx: SimContext,
  state: unknown,
  action: RotationAction,
  { normalBefore }: Pick<SimLive, 'normalBefore'>,
  { opener, r }: { opener: boolean; r: number }
): UnledCharge | undefined {
  if (action.kind !== 'charged' || normalBefore === 'open') return undefined
  const follows = chargeFollows(kit)
  if (
    follows === 'nothing' ||
    (follows === 'normal' && normalBefore) ||
    kit.chargesFreely?.(ctx, state) ||
    kit.chargesFromWalk?.(ctx, state)
  )
    return undefined
  return {
    warning: normalBefore
      ? `${kit.characterKey}: a Charged Attack can't follow a Normal Attack string's last hit or a special attack (N1 goes between them)`
      : `${kit.characterKey}: a Charged Attack needs a Normal Attack right before it ("N1 CA")`,
    ...(action.at !== undefined && { at: action.at }),
    ...(opener && { opener }),
    rotation: r,
  }
}

/**
 * The text with a Normal Attack written before its Charged Attacks at `places` (`UnledCharge.at`):
 * "N1 CA", or in one word where the word is a fallback or goes on ("E?/N1CA", "DN1CA"). None is
 * written after two ("N1 N1 CA"): the first may be a special attack, a third does no more.
 */
export function leadCharges(text: string, places: readonly number[]): string {
  const s = plainRotationText(text)
  const written = plainPlaces(text)
  let out = text
  for (const at of [...new Set(places)].sort((a, b) => b - a)) {
    const before = s.slice(0, at)
    if (/N1\s*N1\s*$/i.test(before)) continue
    const apart = /(?:^|[\s[(])$/.test(before) && !/\/\s*$/.test(before)
    const place = written?.[at] ?? at
    out = `${out.slice(0, place)}N1${apart ? ' ' : ''}${out.slice(place)}`
  }
  return out
}
