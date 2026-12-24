/** juanlab: rotations converted from KQM's database (tools/rotation-library) */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

export interface LibraryRotation {
  members: CharacterKey[]
  main: CharacterKey
  text: string
  opener?: string
  seconds: number
  /** The constellations its script was written at */
  constellations: Partial<Record<CharacterKey, number>>
  /** The source's own DPS per target, for the first screening only */
  dps: number
  source: { name: 'KQM database'; url: string; author: string }
}

/** main → members id (sorted, joined with "|") → up to 3 */
export type RotationLibrary = Record<string, Record<string, LibraryRotation[]>>

export const loadRotationLibrary = async (): Promise<RotationLibrary> =>
  (await import('./rotationLibrary.json'))
    .default as unknown as RotationLibrary

/** The best entry for exactly these members that needs no constellation above theirs */
export function libraryRotation(
  library: RotationLibrary,
  main: CharacterKey,
  members: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
): LibraryRotation | undefined {
  const list = library[main]?.[[...members].sort().join('|')] ?? []
  return list
    .filter((r) =>
      r.members.every(
        (k) => (r.constellations[k] ?? 0) <= (constellations[k] ?? 0)
      )
    )
    .reduce<LibraryRotation | undefined>(
      (best, r) => (!best || r.dps > best.dps ? r : best),
      undefined
    )
}
