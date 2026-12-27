import type { SimulationResult } from './simulationTypes'
import type { SimHit } from './types'

/**
 * The hits of the frames from `from` up to `end`, and where each one went by its index in `hits`.
 * One set off by a hit of theirs is theirs too, on their last frame when it lands after them.
 */
export function hitsWithin(hits: readonly SimHit[], from: number, end: number) {
  const index = new Map<number, number>()
  const within: SimHit[] = []
  hits.forEach((hit, i) => {
    const at = hit.follows ?? hit.t
    if (at < from || at >= end) return
    index.set(i, within.length)
    within.push(hit.t < end ? hit : { ...hit, t: end - 1 })
  })
  return { hits: within, index }
}

/**
 * The last of the kept rotations alone (what a timeline shows), from a run that kept several:
 * its hits (the counted buffs' hit indices remapped), actions, waits, swaps and auras; waits per
 * rotation (`stalls`, averaged). Each sample is cut the same way. A run that kept one: itself.
 */
export function lastRotation(sim: SimulationResult): SimulationResult {
  if (sim.samples?.length) {
    const samples = sim.samples.map(({ probability, result }) => ({
      probability,
      result: lastRotation(result),
    }))
    const first = samples[0].result
    return {
      ...sim,
      hits: first.hits,
      ...(first.tried && { tried: first.tried }),
      start: first.start,
      rotationStarts: first.rotationStarts,
      countedBuffs: first.countedBuffs,
      actions: first.actions,
      waits: first.waits,
      skillUses: first.skillUses,
      optionalSkills: first.optionalSkills,
      skippedOptionalBursts: first.skippedOptionalBursts,
      swaps: first.swaps,
      leftOut: first.leftOut,
      stallSpans: first.stallSpans,
      ...(first.auras && { auras: first.auras }),
      samples,
      frames: samples.reduce((n, s) => n + s.probability * s.result.frames, 0),
      stalls: samples.reduce<Record<string, number>>((out, s) => {
        for (const [label, frames] of Object.entries(s.result.stalls ?? {}))
          out[label] = (out[label] ?? 0) + s.probability * frames
        return out
      }, {}),
    }
  }
  const starts = sim.rotationStarts
  if (!starts || starts.length < 2) return sim
  let from = starts[starts.length - 1]
  let end = sim.start + sim.frames
  let shown = (sim.rotationFrames?.length ?? 0) - 1
  // A rotation that starts by waiting for a cooldown left from the one before (Odette EE alone):
  // shown from its first action, the wait at its end. (The one before it, played the same, from
  // its first action to the last one's.)
  const firstAt = (a: number, b: number) =>
    Math.min(
      ...[...sim.actions, ...(sim.waits ?? [])]
        .filter((x) => x.index === 0 && x.start >= a && x.start < b)
        .map((x) => x.start)
    )
  const prev = starts[starts.length - 2]
  const lastFirst = firstAt(from, end)
  const prevFirst = firstAt(prev, from)
  if (
    Number.isFinite(lastFirst) &&
    Number.isFinite(prevFirst) &&
    sim.stallSpans?.some((w) => w.t >= from && w.t < lastFirst)
  ) {
    from = prevFirst
    end = lastFirst
    shown--
  }
  const within = (t: number) => t >= from && t < end
  const { hits, index } = hitsWithin(sim.hits, from, end)
  const countedBuffs = sim.countedBuffs
    .map((b) => ({
      ...b,
      hits: new Set(
        [...b.hits].flatMap((i) => (index.has(i) ? [index.get(i)!] : []))
      ),
    }))
    .filter((b) => b.hits.size)
  const auras = sim.auras && [
    { t: from, auras: sim.auras.filter((a) => a.t <= from).pop()?.auras ?? {} },
    ...sim.auras.filter((a) => a.t > from && a.t < end),
  ]
  return {
    ...sim,
    ...(auras && { auras }),
    hits,
    ...(sim.tried && { tried: sim.tried.filter((h) => within(h.t)) }),
    start: from,
    frames: end - from,
    rotationStarts: [from],
    countedBuffs,
    actions: sim.actions.filter((a) => within(a.start)),
    waits: sim.waits?.filter((a) => within(a.start)),
    skillUses: sim.skillUses?.filter((u) => within(u.t)),
    optionalSkills: sim.optionalSkills?.filter(
      (s) => s.rotationStart === from || (from !== starts.at(-1) && within(s.t))
    ),
    skippedOptionalBursts: sim.skippedOptionalBursts?.filter((s) =>
      within(s.t)
    ),
    swaps: sim.swaps?.filter((w) => within(w.start)),
    leftOut: sim.leftOut?.filter((o) => o.rotation === shown),
    stallSpans: sim.stallSpans?.filter((w) => within(w.t)),
    stalls: Object.fromEntries(
      Object.entries(sim.stalls ?? {}).map(([label, frames]) => [
        label,
        frames / starts.length,
      ])
    ),
  }
}
