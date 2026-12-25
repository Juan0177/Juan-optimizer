import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { fieldHits } from './rotationEdits'
import { looped, mainTurn } from './rotationStarts'
import { playedOut } from './rotationWordParts'

/*
 * A rotation is a loop, so it can be written from any of its visits. A search finds it from
 * whichever plays a little better; a player writes the setup first and the main DPS's turn last.
 */

/** A loop written from what follows the main DPS's longest turn, so that turn comes last */
export function setupFirst(
  steps: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[] {
  const visits = steps.slice(0, -1)
  const at = mainTurn(visits, main)
  const last = visits[visits.length - 1]
  if (
    steps[steps.length - 1]?.words.length ||
    at < 0 ||
    (last.characterKey === main &&
      fieldHits(last.words) >= fieldHits(visits[at].words))
  )
    return [...steps]
  return looped([...visits.slice(at + 1), ...visits.slice(0, at + 1)])
}

/** What a loop's rotations have in common, whichever visit they are written from and however */
export function loopKey(steps: readonly RotationWordStep[]): string {
  const last = steps[steps.length - 1]
  const visits = (last?.words.length ? steps : steps.slice(0, -1)).map(
    (s) => `${s.characterKey} ${playedOut(s.words).join(' ')}`
  )
  if (last?.words.length) return visits.join('>')
  return visits
    .map((_, at) => [...visits.slice(at), ...visits.slice(0, at)].join('>'))
    .reduce((a, b) => (b < a ? b : a), visits.join('>'))
}
