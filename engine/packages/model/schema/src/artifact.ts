import {
  zodArray,
  zodBoolean,
  zodClampedNumber,
  zodEnumWithDefault,
  zodNumericLiteralWithDefault,
} from '@genshin-optimizer/common/database'
import type {
  ArtifactRarity,
  ArtifactSetKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactRarityKeys,
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allLocationCharacterKeys,
  allMainStatKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import { z } from 'zod'

export const substatSchema = z.object({
  key: zodEnumWithDefault([...allSubstatKeys, ''] as const, ''),
  value: z.number().finite().catch(0),
  initialValue: z.number().finite().optional(),
})

export const artifactSchema = z.object({
  setKey: zodEnumWithDefault(allArtifactSetKeys, allArtifactSetKeys[0]),
  slotKey: zodEnumWithDefault(allArtifactSlotKeys, 'flower'),
  level: zodClampedNumber(0, 20, 0),
  rarity: zodNumericLiteralWithDefault(
    allArtifactRarityKeys,
    5
  ) as z.ZodType<ArtifactRarity>,
  mainStatKey: zodEnumWithDefault(allMainStatKeys, 'hp'),
  location: zodEnumWithDefault([...allLocationCharacterKeys, ''] as const, ''),
  lock: zodBoolean(),
  substats: zodArray(substatSchema),
  totalRolls: z.number().int().min(0).max(9).optional(),
  astralMark: z.boolean().optional(),
  elixirCrafted: z.boolean().optional(),
  unactivatedSubstats: z.array(substatSchema).optional(),
})

export type IArtifact = z.infer<typeof artifactSchema>
export type ISubstat = IArtifact['substats'][number]

/** Sets other tools key by their official names (scanners' GOOD keys), as ours */
const SET_KEY_ALIASES: Partial<Record<string, ArtifactSetKey>> = {
  EpochalAdvent: 'LegacyOfTheFirstChronicle',
  EmpyreanSojourn: 'PreludeOfTheKingfisherCanopy',
}

/** An artifact; undefined for a set this version doesn't know (never filed under another set) */
export function parseArtifact(obj: unknown): IArtifact | undefined {
  if (!obj || typeof obj !== 'object') return undefined
  const written = (obj as { setKey?: unknown }).setKey
  const setKey =
    typeof written === 'string' ? (SET_KEY_ALIASES[written] ?? written) : ''
  if (!(allArtifactSetKeys as readonly string[]).includes(setKey))
    return undefined
  const result = artifactSchema.safeParse({ ...obj, setKey })
  return result.success ? result.data : undefined
}
