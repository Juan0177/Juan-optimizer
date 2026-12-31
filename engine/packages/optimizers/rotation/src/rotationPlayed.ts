import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate, RotationScore } from './rotationCandidate'
import { CHECKED_OFFSETS } from './rotationClimb'
import type { OpenerPlay } from './rotationFirst'
import { withoutActions } from './rotationLeftOut'
import { setupFirst } from './rotationLoop'
import type { RotationSearchPlayer } from './rotationSearchPool'

/** Written another way, a rotation is the same one if it is worth this share of it at least */
const SAME = 0.997

/** What a play is worth instead of its DPS (`fightObjective`) */
export type RotationObjective = (score: RotationScore) => number | undefined

/** A rotation played at every swap time a search checks (`CHECKED_OFFSETS`) */
export interface PlayedAtSwaps {
  /** Its play at the tab's own swap time */
  score: RotationScore
  /** All that its plays warn of */
  warnings: string[]
  /** …with its average over them (`estimate`) */
  play: RotationCandidate
}

/** Undefined: it can't be played, or its player ended */
export async function playedAtSwaps(
  player: Pick<RotationSearchPlayer, 'play'>,
  { text, opener }: { text: string; opener?: OpenerPlay },
  objective: RotationObjective = () => undefined
): Promise<PlayedAtSwaps | undefined> {
  const plays = await Promise.all(
    CHECKED_OFFSETS.map((swapOffset) =>
      player.play({ text, opener, swapOffset, samples: 1 })
    )
  )
  const [first] = plays
  if (!first || !(first.dps > 0)) return undefined
  const good = plays.flatMap((s) => (s && s.dps > 0 ? [s] : []))
  const worth = (s: RotationScore) => objective(s) ?? s.dps
  const own = objective(first)
  return {
    score: own === undefined ? first : { ...first, objective: own },
    warnings: [...new Set(good.flatMap((s) => s.warnings))],
    play: {
      ...first,
      text,
      estimate: good.reduce((sum, s) => sum + worth(s), 0) / good.length,
    },
  }
}

/** Whether a rotation written another way plays about the same and warns of nothing new */
const isSame = (as: PlayedAtSwaps, own: PlayedAtSwaps | undefined) =>
  !!own &&
  own.play.estimate >= as.play.estimate * SAME &&
  own.warnings.every((warning) => as.warnings.includes(warning))

/**
 * `playedAtSwaps`, the rotation written without what its player leaves out each time for being late
 * (a string they never finish as far as it goes) where it plays about the same so
 */
export async function playedInTime(
  player: Pick<RotationSearchPlayer, 'play'>,
  { text, opener }: { text: string; opener?: OpenerPlay },
  members: readonly RotationMember[],
  objective?: RotationObjective
): Promise<PlayedAtSwaps | undefined> {
  const as = await playedAtSwaps(player, { text, opener }, objective)
  const { cut, leftOut = [] } = as?.score ?? {}
  const written =
    (leftOut.length || cut) && withoutActions(text, leftOut, members, cut)
  if (!as || !written) return as
  const own = await playedAtSwaps(player, { text: written, opener }, objective)
  return isSame(as, own) ? own : as
}

/**
 * A rotation of `main`'s written from its setup, its longest turn last, where it plays about the
 * same so and warns of nothing new; else as it is
 */
export async function fromItsSetup(
  text: string,
  {
    members,
    main,
    player,
    objective,
  }: {
    members: readonly RotationMember[]
    main: CharacterKey
    player: Pick<RotationSearchPlayer, 'play'>
    objective?: RotationObjective
  }
): Promise<string> {
  const written = wordsRotationText(
    setupFirst(rotationWords(text, members), main)
  )
  if (written === text) return text
  const [as, own] = await Promise.all(
    [text, written].map((each) =>
      playedAtSwaps(player, { text: each }, objective)
    )
  )
  return as && isSame(as, own) ? written : text
}
