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
  (await import('./rotationLibrary.json')).default as unknown as RotationLibrary
