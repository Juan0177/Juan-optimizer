import type {
  RotationCandidate,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { ErShort, FoundRun, RotationPlayed } from './rotationSearchSource'

/* What a rotation search shows of itself, while it runs and once it ended */

/** A gain below this share is none */
export const NO_GAIN = 1e-4

/** A rotation with builds of its own: its figures are the tab's own once it is used */
export interface FoundRotation extends RotationPlayed {
  dps: number
  /** Its length (s) */
  time: number
  /** Its play: the Energy Recharge it needs, with its own builds */
  play: RotationCandidate
  /** Seconds its builds take to defeat the tab's enemy, where that is scored */
  clear?: number
  /** The run that found its builds; none: the one the tab shows, or let go to save memory */
  run?: FoundRun
  /** Of yours: who has too little Energy Recharge for it, so its DPS counts Bursts that aren't ready */
  short?: ErShort
}

/** What a search is at */
export interface SearchStage {
  phase: 'firstBuilds' | 'starting' | 'search' | 'finishing'
}

/** The rotation being checked: its first rotation is looked for, then its builds */
export interface CheckedNow extends RotationPlayed {
  step: 'first' | 'builds'
}

/** What a search has found, while it runs and at its end */
export interface SearchView {
  /** Best first; without yours */
  found: FoundRotation[]
  /** The rotation written, with its builds: only of a search that started from it */
  yours?: FoundRotation
  played: number
  checking?: CheckedNow
}

export interface SearchOutcome extends SearchView {
  ended: RotationSearchResult['ended']
}

/** A rotation just tried, and how it stands beside the best found */
export interface TriedNow extends RotationPlayed {
  /** Better; behind; so far behind that its play ended early; or more than the team can do */
  as: 'better' | 'behind' | 'low' | 'out'
}

/**
 * What a rotation gains over another: a faster clear where the fight against the tab's enemy is
 * scored (any beats none within its limit), else more DPS
 */
export const gainOver = (
  own: Pick<FoundRotation, 'dps' | 'clear'>,
  other: Pick<FoundRotation, 'dps' | 'clear'>
) =>
  own.clear === undefined && other.clear === undefined
    ? own.dps / other.dps - 1
    : (other.clear ?? Number.POSITIVE_INFINITY) /
        (own.clear ?? Number.POSITIVE_INFINITY) -
      1

/**
 * The rotation of yours that others have to beat: none where its builds can't charge it, unless
 * only that one is changed (`tweaks`)
 */
export const yoursToBeat = (
  yours: FoundRotation | undefined,
  tweaks: boolean
) => (yours?.short && !tweaks ? undefined : yours)

/** Rotations listed of a search at most */
export const MOST_LISTED = 25

/** Those a search lists: with one of yours to beat, only what beats it */
export const listedRotations = (
  found: readonly FoundRotation[],
  toBeat: FoundRotation | undefined,
  most: number
): FoundRotation[] =>
  found.filter((r) => !toBeat || gainOver(r, toBeat) > NO_GAIN).slice(0, most)
