import {
  allArtifactSlotKeys,
  allLocationCharacterKeys,
} from '@genshin-optimizer/gi/consts'
import { z } from 'zod'

const location = z.union([z.literal(''), z.enum(allLocationCharacterKeys)])
const gearChange = z.object({ before: location, after: location })
const buildGear = z.object({
  artifactIds: z.record(z.enum(allArtifactSlotKeys), z.string().optional()),
  weaponId: z.string().optional(),
})

export const teamEquipmentUndoSchema = z.object({
  artifacts: z.record(z.string(), gearChange),
  weapons: z.record(z.string(), gearChange),
  builds: z.record(
    z.string(),
    z.object({ before: buildGear, after: buildGear })
  ),
  /** The saved build each member was on before Equip switched it to its equipped build */
  loadouts: z.record(z.string(), z.string()).optional(),
  /** Saved builds Equip made of the gear of the characters it took pieces from (Undo removes unused ones) */
  backupBuildIds: z.array(z.string()).optional(),
})
export type TeamEquipmentUndo = z.infer<typeof teamEquipmentUndoSchema>

export const teamBuildSaveSchema = z.record(
  z.string(),
  z.object({
    previousType: z.enum(['equipped', 'real']),
    previousBuildId: z.string(),
    savedBuildId: z.string(),
    /** The saved build's gear before and after Save put the result in it (absent: Save made a new build) */
    previousGear: buildGear.optional(),
    savedGear: buildGear.optional(),
  })
)
export type TeamBuildSave = z.infer<typeof teamBuildSaveSchema>
