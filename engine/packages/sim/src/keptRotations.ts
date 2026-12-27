import { summarizeSamples } from './rotationSamples'
import type { SimulationResult } from './simulationTypes'

/**
 * The rotations from the `from`th on of a play kept whole (`keep: 'play'`), as a play of the same
 * rotations that kept only those has them (`keep: 'last2'` is `from` = repeats − 2, at least 2
 * repeats): its hits (the counted buffs' hit indices remapped), actions, waits, swaps, auras, kit
 * resources and the warnings of the actions that failed in them. One simulation then serves both a rotation's
 * steady damage and the whole play its energy is tracked over.
 */
export function keptRotations(
  sim: SimulationResult,
  from: number
): SimulationResult {
  if (sim.samples?.length)
    return summarizeSamples(
      sim.samples.map(({ probability, result }) => ({
        probability,
        result: keptRotations(result, from),
      }))
    )
  const starts = sim.rotationStarts ?? []
  if (sim.start !== 0 || from < 0 || from >= starts.length)
    throw new Error('Only a whole play can be cut to its rotations')
  const start = starts[from]
  const end = sim.start + sim.frames
  const within = (t: number) => t >= start && t < end
  const first = sim.hits.findIndex((h) => h.t >= start)
  const skipped = first < 0 ? sim.hits.length : first
  const failedBefore = new Set(
    (sim.failedAt ?? []).filter((f) => f.rotation < from).map((f) => f.warning)
  )
  const stallSpans = (sim.stallSpans ?? []).filter((w) => within(w.t))
  const before = sim.auras?.filter((a) => a.t <= start).pop()
  const resources = (sim.resources ?? []).filter(
    (w) => w.end > start && w.start < end
  )
  const leftOut = (sim.leftOut ?? []).filter((o) => o.rotation >= from)
  const { failedAt: _, leftOut: __, resources: ___, ...kept } = sim
  return {
    ...kept,
    hits: sim.hits.slice(skipped),
    ...(sim.tried && { tried: sim.tried.filter((h) => within(h.t)) }),
    frames: end - start,
    start,
    rotationStarts: starts.slice(from),
    countedBuffs: sim.countedBuffs.flatMap((buff) => {
      const hits = new Set(
        [...buff.hits].filter((i) => i >= skipped).map((i) => i - skipped)
      )
      return hits.size ? [{ ...buff, hits }] : []
    }),
    ...(resources.length > 0 && { resources }),
    ...(sim.auras && {
      auras: [
        { t: start, auras: before?.auras ?? {} },
        ...sim.auras.filter((a) => a.t > start),
      ],
    }),
    warnings: sim.warnings.filter((_, i) => !failedBefore.has(i)),
    ...(sim.unledCharges && {
      unledCharges: sim.unledCharges.filter((c) => c.rotation >= from),
    }),
    actions: sim.actions.filter((a) => within(a.start)),
    ...(sim.waits && { waits: sim.waits.filter((a) => within(a.start)) }),
    ...(sim.skillUses && {
      skillUses: sim.skillUses.filter((u) => within(u.t)),
    }),
    ...(sim.optionalSkills && {
      optionalSkills: sim.optionalSkills.filter(
        (s) => s.rotationStart >= start
      ),
    }),
    ...(sim.skippedOptionalBursts && {
      skippedOptionalBursts: sim.skippedOptionalBursts.filter((s) =>
        within(s.t)
      ),
    }),
    ...(sim.swaps && { swaps: sim.swaps.filter((w) => within(w.start)) }),
    ...(leftOut.length > 0 && { leftOut }),
    ...(sim.applications && {
      applications: sim.applications.filter((a) => a.t >= start),
    }),
    ...(sim.stallSpans && {
      stallSpans,
      stalls: stallSpans.reduce<Record<string, number>>((out, w) => {
        out[w.label] = (out[w.label] ?? 0) + w.frames
        return out
      }, {}),
    }),
  }
}
