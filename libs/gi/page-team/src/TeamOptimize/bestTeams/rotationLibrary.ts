/**
 * juanlab: rotations converted from KQM's database (tools/rotation-library), and those of Prydwen's
 * character pages (`prydwenRotations.json`)
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'

export interface LibraryRotation {
  members: CharacterKey[]
  main: CharacterKey
  text: string
  opener?: string
  seconds: number
  /** The constellations its script was written at */
  constellations: Partial<Record<CharacterKey, number>>
  /** The source's own DPS per target (Prydwen's: an estimate), for the first screening only */
  dps: number
  source: { name: 'KQM database' | 'Prydwen'; url: string; author: string }
}

/** main → members id (sorted, joined with "|") → up to 3 of each source */
export type RotationLibrary = Record<string, Record<string, LibraryRotation[]>>

/** Prydwen's: no DPS, only the team's share of the best one it is compared with (not always) */
export interface PrydwenRotation
  extends Omit<LibraryRotation, 'dps' | 'source'> {
  share?: number
  source: { name: 'Prydwen'; url: string }
}
export type PrydwenRotations = Record<string, Record<string, PrydwenRotation[]>>

/** The share of a team compared with no other: under most of those that are (nothing says it) */
const UNKNOWN_SHARE = 0.8

/** Made without constellations: 4★ and the Traveler aside, whose are free */
const isC0 = ({ constellations }: LibraryRotation) =>
  Object.entries(constellations).every(
    ([k, c]) =>
      !c ||
      k.startsWith('Traveler') ||
      getCharStat(k as CharacterKey).rarity < 5
  )

/**
 * Both sources as one library, neither changed. A Prydwen team is taken for its share of the main's
 * best DPS in KQM's database without constellations, as Prydwen's are (the teams both have agree
 * within a tenth); a main with none there: of what the others usually reach. Where KQM's database
 * has the same team its rotations come first, having been simulated.
 */
export function mergedLibrary(
  kqm: RotationLibrary,
  prydwen: PrydwenRotations
): RotationLibrary {
  const bestOf = (teams: RotationLibrary[string]) =>
    Object.values(teams)
      .flat()
      .filter(isC0)
      .reduce((best, { dps }) => Math.max(best, dps), 0)
  const bests = Object.values(kqm)
    .map(bestOf)
    .filter((dps) => dps > 0)
    .sort((a, b) => a - b)
  const usual = bests[Math.floor(bests.length / 2)] ?? 1
  const out: RotationLibrary = { ...kqm }
  for (const [main, teams] of Object.entries(prydwen)) {
    const known = kqm[main] ?? {}
    const best = bestOf(known) || usual
    const merged = { ...known }
    for (const [id, list] of Object.entries(teams)) {
      const simulated = known[id] ?? []
      const most = Math.min(...simulated.map(({ dps }) => dps - 1))
      merged[id] = [
        ...simulated,
        ...list.map(({ share = UNKNOWN_SHARE, source, ...rotation }) => ({
          ...rotation,
          dps: Math.min(Math.round(share * best), most),
          source: { ...source, author: '' },
        })),
      ]
    }
    out[main] = merged
  }
  return out
}

export const loadRotationLibrary = async (): Promise<RotationLibrary> => {
  const [kqm, prydwen] = await Promise.all([
    import('./rotationLibrary.json'),
    import('./prydwenRotations.json'),
  ])
  return mergedLibrary(
    kqm.default as unknown as RotationLibrary,
    prydwen.default as unknown as PrydwenRotations
  )
}
