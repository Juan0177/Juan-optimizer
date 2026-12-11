import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'
import type { SimulationResult } from '../simulationTypes'

type SimulateOptions = Parameters<typeof simulateRotation>[0]
export type Cons = number | Partial<Record<CharacterKey, number>>

export interface PlayOptions
  extends Partial<Omit<SimulateOptions, 'rotation' | 'members'>> {
  /** One constellation for every member, or each member's */
  cons?: Cons
}

/** Members named by their keys, as the writer reads them */
export const names = (members: readonly CharacterKey[]) =>
  members.map((characterKey) => ({ characterKey, name: characterKey }))

/** Each member's element from the game data */
export const elementsOf = (members: readonly CharacterKey[]) =>
  Object.fromEntries(members.map((k) => [k, getCharEle(k)]))

export const constellationsOf = (
  members: readonly CharacterKey[],
  cons: Cons = {}
) =>
  typeof cons === 'number'
    ? Object.fromEntries(members.map((k) => [k, cons]))
    : cons

/** A written rotation played once by the members' kits, every hit kept */
export function play(
  text: string,
  members: CharacterKey[],
  { cons, ...options }: PlayOptions = {}
): SimulationResult {
  return simulateRotation({
    rotation: parseRotation(text, names(members)),
    members,
    elements: elementsOf(members),
    constellations: constellationsOf(members, cons),
    repeats: 1,
    keep: 'all',
    ...options,
  })
}

/** The frames of the hits with a label */
export const hitFrames = (sim: SimulationResult, label: string) =>
  sim.hits.filter((h) => h.label === label).map((h) => h.t)

/** The hits of one member, or of one member at a path ("skill.dmg") */
export const hitsOf = (
  sim: SimulationResult,
  member: CharacterKey,
  path?: string
) =>
  sim.hits.filter(
    (h) => h.characterKey === member && (!path || h.path.join('.') === path)
  )
