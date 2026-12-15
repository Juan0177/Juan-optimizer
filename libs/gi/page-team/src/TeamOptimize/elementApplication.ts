import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** The elements, in the game's order, that a hit can apply */
const ELEMENTS = [
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'dendro',
  'anemo',
  'geo',
] as const
export type AppliedElement = (typeof ELEMENTS)[number]

/** The auras that count as an element staying on the enemy (Frozen holds Cryo, Quicken Dendro…) */
const AURAS: Partial<Record<AppliedElement, readonly string[]>> = {
  pyro: ['pyro', 'burning'],
  hydro: ['hydro'],
  electro: ['electro'],
  cryo: ['cryo', 'frozen'],
  dendro: ['dendro', 'quicken', 'burning'],
}

export interface ElementApplied {
  element: AppliedElement
  /** Hits that applied it through their ICD, a second and a rotation */
  perSecond: number
  perRotation: number
  /** Its gauge applied a second (1U = 25 durability) */
  unitsPerSecond: number
  /** Share of the time its aura is on the enemy (Anemo and Geo stay on nothing: none) */
  aura?: number
}

export interface ElementApplication {
  elements: ElementApplied[]
  /** Each member's own, without the enemy's aura */
  members: { characterKey: CharacterKey; elements: ElementApplied[] }[]
}

type Counts = Map<AppliedElement, { count: number; units: number }>

/** One play's own applications over its kept rotations: counted, and its auras' frames */
function tallyPlay(sim: SimulationResult) {
  const from = sim.start
  const to = sim.start + sim.frames
  const counts = (list: NonNullable<SimulationResult['applications']>) => {
    const out: Counts = new Map()
    for (const a of list) {
      const element = a.element as AppliedElement
      if (!ELEMENTS.includes(element)) continue
      const c = out.get(element) ?? { count: 0, units: 0 }
      c.count++
      c.units += a.durability / 25
      out.set(element, c)
    }
    return out
  }
  const shown = (sim.applications ?? []).filter((a) => a.t >= from && a.t < to)
  const auraFrames = new Map<AppliedElement, number>()
  const log = sim.auras ?? []
  for (const [i, entry] of log.entries()) {
    const span = Math.min(to, log[i + 1]?.t ?? to) - Math.max(from, entry.t)
    if (span <= 0) continue
    for (const element of ELEMENTS)
      if (AURAS[element]?.some((aura) => aura in entry.auras))
        auraFrames.set(element, (auraFrames.get(element) ?? 0) + span)
  }
  return {
    seconds: sim.frames / 60,
    rotations: Math.max(
      1,
      (sim.rotationStarts ?? []).filter((s) => s >= from && s < to).length
    ),
    frames: sim.frames,
    all: counts(shown),
    members: new Map(
      [...new Set(shown.map((a) => a.characterKey))].map((ck) => [
        ck,
        counts(shown.filter((a) => a.characterKey === ck)),
      ])
    ),
    auraFrames,
  }
}

/**
 * The elements the shown play applies to the enemy (`SimulationResult.applications`, with its
 * `auraTimeline`): the hits that applied theirs through their ICD, a second, a rotation and in
 * gauge, and how long each one's aura stays on. A play with random effects counts every sample's
 * own play, weighed by its chance. Undefined: the play did not record them.
 */
export function elementApplication(
  sim: SimulationResult
): ElementApplication | undefined {
  const plays = sim.samples?.length
    ? sim.samples.map((s) => ({ chance: s.probability, sim: s.result }))
    : [{ chance: 1, sim }]
  if (plays.some((p) => !p.sim.applications || !(p.sim.frames > 0)))
    return undefined
  const tallies = plays.map((p) => ({ chance: p.chance, ...tallyPlay(p.sim) }))
  const rates = (
    of: (t: (typeof tallies)[number]) => Counts | undefined,
    withAura: boolean
  ) =>
    ELEMENTS.flatMap((element): ElementApplied[] => {
      if (!tallies.some((t) => of(t)?.get(element)?.count)) return []
      const weighed = (value: (t: (typeof tallies)[number]) => number) =>
        tallies.reduce((sum, t) => sum + t.chance * value(t), 0)
      const counted = (t: (typeof tallies)[number]) =>
        of(t)?.get(element) ?? { count: 0, units: 0 }
      return [
        {
          element,
          perSecond: weighed((t) => counted(t).count / t.seconds),
          perRotation: weighed((t) => counted(t).count / t.rotations),
          unitsPerSecond: weighed((t) => counted(t).units / t.seconds),
          ...(withAura &&
            AURAS[element] && {
              aura: weighed((t) => (t.auraFrames.get(element) ?? 0) / t.frames),
            }),
        },
      ]
    })
  const memberKeys = [...new Set(tallies.flatMap((t) => [...t.members.keys()]))]
  return {
    elements: rates((t) => t.all, true),
    members: memberKeys.map((characterKey) => ({
      characterKey,
      elements: rates((t) => t.members.get(characterKey), false),
    })),
  }
}
