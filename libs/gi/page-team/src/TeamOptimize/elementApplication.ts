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

/**
 * The elements the shown play applies to the enemy (`SimulationResult.applications`, with its
 * `auraTimeline`): the hits that applied theirs through their ICD, a second, a rotation and in
 * gauge, and how long each one's aura stays on. Undefined: the play did not record them.
 */
export function elementApplication(
  sim: SimulationResult
): ElementApplication | undefined {
  const { applications } = sim
  if (!applications || !(sim.frames > 0)) return undefined
  const from = sim.start
  const to = sim.start + sim.frames
  const seconds = sim.frames / 60
  const rotations = Math.max(
    1,
    (sim.rotationStarts ?? []).filter((s) => s >= from && s < to).length
  )
  const shown = applications.filter((a) => a.t >= from && a.t < to)
  const auraFrames = new Map<AppliedElement, number>()
  const log = sim.auras ?? []
  for (const [i, entry] of log.entries()) {
    const span = Math.min(to, log[i + 1]?.t ?? to) - Math.max(from, entry.t)
    if (span <= 0) continue
    for (const element of ELEMENTS)
      if (AURAS[element]?.some((aura) => aura in entry.auras))
        auraFrames.set(element, (auraFrames.get(element) ?? 0) + span)
  }
  const tally = (list: typeof shown, withAura: boolean) =>
    ELEMENTS.flatMap((element): ElementApplied[] => {
      const own = list.filter((a) => a.element === element)
      if (!own.length) return []
      const units = own.reduce((sum, a) => sum + a.durability / 25, 0)
      return [
        {
          element,
          perSecond: own.length / seconds,
          perRotation: own.length / rotations,
          unitsPerSecond: units / seconds,
          ...(withAura &&
            AURAS[element] && {
              aura: (auraFrames.get(element) ?? 0) / sim.frames,
            }),
        },
      ]
    })
  const members = [...new Set(shown.map((a) => a.characterKey))].map(
    (characterKey) => ({
      characterKey,
      elements: tally(
        shown.filter((a) => a.characterKey === characterKey),
        false
      ),
    })
  )
  return { elements: tally(shown, true), members }
}
