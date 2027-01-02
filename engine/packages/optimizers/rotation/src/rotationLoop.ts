import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { visitHits } from './rotationEdits'
import { looped, mainTurn } from './rotationStarts'
import { playedOut } from './rotationWordParts'

/*
 * A rotation is a loop, so it can be written from any of its visits. A search finds it from
 * whichever plays a little better; a player writes the setup first and the main DPS's turn last.
 */

/** A rotation's visits, without its loop back */
const visitsOf = (steps: readonly RotationWordStep[]) =>
  steps[steps.length - 1]?.words.length ? steps : steps.slice(0, -1)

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
    (last.characterKey === main && visitHits(last) >= visitHits(visits[at]))
  )
    return [...steps]
  return looped([...visits.slice(at + 1), ...visits.slice(0, at + 1)])
}

/** How many visits come after the main DPS's last one */
function afterMain(steps: readonly RotationWordStep[], main: CharacterKey) {
  const keys = visitsOf(steps).map((s) => s.characterKey)
  const at = keys.lastIndexOf(main)
  return at < 0 ? 0 : keys.length - 1 - at
}

/**
 * Changes of a rotation begin where it does: who plays before the main DPS there isn't put after
 * them, which is the same loop with a worse first round, and a little more or less DPS by chance
 */
export function beginsLike(
  written: readonly RotationWordStep[],
  main: CharacterKey
) {
  const most = afterMain(written, main)
  return (steps: RotationWordStep[]): RotationWordStep[] => {
    if (afterMain(steps, main) <= most) return steps
    const visits = visitsOf(steps)
    const at = mainTurn(visits, main)
    const turned = [...visits.slice(at + 1), ...visits.slice(0, at + 1)]
    return visits.length === steps.length ? turned : looped(turned)
  }
}

/** What a loop's rotations have in common, whichever visit they are written from and however */
export function loopKey(steps: readonly RotationWordStep[]): string {
  const visits = visitsOf(steps).map(
    (s) => `${s.characterKey} ${playedOut(s.words).join(' ')}`
  )
  if (visits.length === steps.length) return visits.join('>')
  return visits
    .map((_, at) => [...visits.slice(at), ...visits.slice(0, at)].join('>'))
    .reduce((a, b) => (b < a ? b : a), visits.join('>'))
}

/** …also where they are written from the middle of a visit, which begins and ends them then */
export function wholeLoopKey(steps: readonly RotationWordStep[]): string {
  const visits = visitsOf(steps)
  return visits.length === steps.length
    ? loopKey(steps)
    : loopKey(looped([...visits.slice(1), visits[0]]))
}

/** A loop is cut at this many of the main DPS's visits at most, into ones with so many of them */
const MOST_CUTS = 4
const MOST_IN_CUT = 2

/**
 * A rotation in other numbers of the main DPS's visits: from after one of them to the end of the
 * next, or of the one after that, as a loop of its own with everyone in it; one with a single visit
 * twice
 */
export function inOtherVisits(
  steps: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[][] {
  const visits = visitsOf(steps)
  const twice = [...visits, ...visits]
  const ends = twice.flatMap((s, i) => (s.characterKey === main ? [i] : []))
  const count = ends.length / 2
  if (count < 2) return count ? [looped(twice)] : []
  const everyone = [...new Set(visits.map((s) => s.characterKey))]
  const cut = (end: number, most: number) => {
    const own = twice.slice(ends[end - most] + 1, ends[end] + 1)
    const away = everyone
      .filter((key) => own.every((s) => s.characterKey !== key))
      .map((key) =>
        visits
          .filter((s) => s.characterKey === key)
          .reduce((a, b) => (b.words.length > a.words.length ? b : a))
      )
    return looped([...away, ...own])
  }
  return Array.from({ length: Math.min(count - 1, MOST_IN_CUT) }, (_, less) =>
    Array.from({ length: Math.min(count, MOST_CUTS) }, (_, at) =>
      cut(count + at, less + 1)
    )
  ).flat()
}

/** What the supports play before the main DPS does, in the shortest loop a rotation has of that */
export const setupOf = (
  steps: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[] =>
  [looped(visitsOf(steps)), ...inOtherVisits(steps, main)]
    .map((loop) =>
      visitsOf(setupFirst(loop, main)).filter((s) => s.characterKey !== main)
    )
    .reduce((a, b) => (b.length < a.length ? b : a))
