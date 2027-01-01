import type { ReactionCore } from './reactionCore'

/** Lunar-Bloom's Verdant Dew and Moonridge Dew */
export function createVerdantDew(core: ReactionCore) {
  const { dewRate } = core

  // Lunar-Bloom's Verdant Dew (gcsim: a dew per 146 frames during the 149 after a Lunar-Bloom)
  let dewUntil = -1
  let dewPartial = 0
  let dew = 0
  let moonridgeDew = 0
  let dewFrame = 0
  const dewAt = (t: number) => {
    for (; dewFrame < t; dewFrame++)
      if (dew < 3 && dewFrame <= dewUntil) {
        dewPartial += dewRate(dewFrame)
        if (dewPartial >= 146) {
          dew++
          dewPartial = 0
        }
      }
    return dew
  }
  /** Frames from `t` until a Dew is there, if Lunar-Blooms go on; Infinity without one lately */
  const dewWaitAt = (t: number) => {
    if (dewAt(t) + moonridgeDew >= 1) return 0
    if (dewUntil < t) return Number.POSITIVE_INFINITY
    let partial = dewPartial
    let frame = t
    while (partial < 146) partial += dewRate(frame++)
    return frame - t
  }
  const openDew = (end: number) => {
    dewUntil = end
  }
  const addMoonridgeDew = () => {
    moonridgeDew = Math.min(3, moonridgeDew + 1)
  }
  const consumeDewAt = (t: number, amount: number) => {
    dewAt(t)
    const requested = Math.max(0, Math.trunc(amount))
    const verdant = Math.min(dew, requested)
    const moon = Math.min(moonridgeDew, requested - verdant)
    dew -= verdant
    moonridgeDew -= moon
    return verdant + moon
  }
  const moonridgeDewCount = () => moonridgeDew
  return {
    addMoonridgeDew,
    consumeDewAt,
    dewAt,
    dewWaitAt,
    moonridgeDewCount,
    openDew,
  }
}
