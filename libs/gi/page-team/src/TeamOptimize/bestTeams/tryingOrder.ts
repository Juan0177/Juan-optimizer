// juanlab: find the best teams, the order the candidates are tried in, should time run out

/** Of the candidates tried first, an adapted rotation comes after so many ready ones */
const READY_BETWEEN = 4
/** The first one, while there is time for few */
const READY_FIRST = 8

/**
 * The open team, then by score, with the adapted rotations (all scored below) taking the places kept
 * for them as they go, or those of the ready ones there are not
 */
export function tryingOrder<C extends { rotation: { kind: string } }>(
  candidates: readonly C[],
  isOpen: (c: C) => boolean
) {
  const open = candidates.filter(isOpen)
  const others = candidates.filter((c) => !isOpen(c))
  const adapted = others.filter((c) => c.rotation.kind === 'adapted')
  const ready = others.filter((c) => c.rotation.kind !== 'adapted')
  /** Ready ones since the last adapted one */
  let since = 0
  let adaptedSeen = false
  return {
    left: () => open.length + ready.length + adapted.length,
    /** The next to try, once. `short`: there is time for few in all */
    next(short: boolean): C | undefined {
      if (open.length) return open.shift()
      const wait = short && !adaptedSeen ? READY_FIRST : READY_BETWEEN
      if (adapted.length && (since >= wait || !ready.length)) {
        since = 0
        adaptedSeen = true
        return adapted.shift()
      }
      since++
      return ready.shift()
    },
  }
}
