import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import type { EleEnemyResKey } from '@genshin-optimizer/gi/keymap'
import type { BuildTc } from './BuildTcDataManager'
import type { CustomEnemy, InnateAura, TeamFightSettings } from './TeamEnemy'
import type { TeamBuildSave, TeamEquipmentUndo } from './TeamEquipmentUndo'
import type { TeamOpt, TeamOptBuffState } from './TeamOpt'

export const rotationDocumentFields = [
  'Text',
  'Draft',
  'Opener',
  'OpenerDraft',
  'Timing',
  'Cons',
  'Members',
  'Cadence',
  'Enemy',
  'Copied',
  'Played',
  'Manual',
  'UseAttacks',
  'ConstellationRotations',
  'CombinationRotations',
] as const

export type RotationDocumentField = (typeof rotationDocumentFields)[number]

type RotationDocument = Partial<Record<RotationDocumentField, string>>

type RotationDocuments = {
  inventory?: RotationDocument
  kqm?: RotationDocument
}

export function validateRotationDocuments(
  value: RotationDocuments | undefined
): RotationDocuments {
  const documents: RotationDocuments = {}
  for (const mode of ['inventory', 'kqm'] as const) {
    const document = value?.[mode]
    if (!document) continue
    const fields: RotationDocument = {}
    for (const field of rotationDocumentFields)
      if (typeof document[field] === 'string') fields[field] = document[field]
    if (Object.keys(fields).length) documents[mode] = fields
  }
  return documents
}

export const buildTypeKeys = ['equipped', 'real', 'tc'] as const

export type BuildTypeKey = (typeof buildTypeKeys)[number]

/** The build a member used before a theorycraft build (TC, Direct stats, imported): where "back" goes */
export type PreviousBuild = {
  buildType: Exclude<BuildTypeKey, 'tc'>
  buildId: string
}

export type LoadoutDatum = {
  teamCharId: string
  buildType: BuildTypeKey
  buildId: string
  buildTcId: string
  compare: boolean
  compareType: BuildTypeKey
  compareBuildId: string
  compareBuildTcId: string
  /** Kept while the member is on a theorycraft build (this team's own, unlike the loadout's) */
  previousBuild?: PreviousBuild
}

export interface Team {
  name: string
  description: string

  enemyOverride: Partial<
    Record<
      EleEnemyResKey | 'enemyLevel' | 'enemyDefRed_' | 'enemyDefIgn_',
      number
    >
  >
  conditional: {
    resonance: { [key: string]: string }
    reaction: { [key: string]: string }
  }
  loadoutData: Array<LoadoutDatum | undefined>
  lastEdit: number
  rotationDocuments?: RotationDocuments
  equipmentUndo?: TeamEquipmentUndo
  savedOptimization?: TeamBuildSave
  /** Team Optimize settings: only stored once the user sets something there */
  teamOpt?: TeamOpt
  /**
   * Buffs set by hand for a member's own pages, by whose pages they are ('' = off): over what the
   * rotation says, there only (Team optimize, KQM and the team's DPS do not read them)
   */
  buffsByHand?: Partial<Record<CharacterKey, TeamOptBuffState[]>>
  /**
   * The enemy preset last applied (a Stygian Onslaught boss: `stygian:<boss>:<phase>`): shown by
   * name while `enemyOverride` still has its RES
   */
  enemyPreset?: string
  /**
   * The enemy's HP, when it is set by hand (a Stygian Onslaught boss's is its preset's): how long
   * the team takes to defeat it
   */
  enemyHp?: number
  /** How the team plays a boss's mechanics where its fight cannot tell (the Moongecko's) */
  fightSettings?: TeamFightSettings
  /** The enemy can't be frozen (see `TeamEnemy.freezeImmune`) */
  freezeImmune?: boolean
  /** The enemy's own element (see `TeamEnemy.innateAura`) */
  innateAura?: InnateAura
  /** The custom enemy kept while a boss is set (see `TeamEnemy.customEnemy`) */
  customEnemy?: CustomEnemy
  /**
   * The team this one is a version of (KQM's versions: one or two members swapped, compared under
   * the original's settings): the original's id. Absent: not a version
   */
  versionOf?: string
  /** A version's own constellations, over the original's KQM ones (the rest are shared) */
  versionCons?: Partial<Record<CharacterKey, number>>
  /**
   * Whether a version is also shown on the main Teams tab (absent/false: hidden there so versions
   * stay in their original's Versions panel without cluttering the Teams list)
   */
  showInTeams?: boolean
  /**
   * Imported from a team link (another site's): its members start on that site's builds as
   * theorycraft builds, and Optimize team switches the members the player has to their own gear
   */
  importedFrom?: {
    name?: string
    url?: string
    /** The original source’s benchmark DPS. */
    referenceDps?: number
    referenceDamage?: number
    referenceRotationSeconds?: number
    referenceNote?: string
    /** The characters the player did not have: the import added them (not theirs until built) */
    added?: CharacterKey[]
  }
}

export type LoadoutExportSetting = {
  convertEquipped: boolean
  convertbuilds: string[]
  convertTcBuilds: string[]
  exportCustomMultiTarget: number[]
  /** A build that is not saved here (one KQM found), which the member uses in the export */
  buildInUse?: BuildTc
}

export const defLoadoutExportSetting = (): LoadoutExportSetting => ({
  convertEquipped: false,
  convertbuilds: [],
  convertTcBuilds: [],
  exportCustomMultiTarget: [],
})

export type LoadoutDataExportSetting = Array<LoadoutExportSetting>

export type ArtifactData = {
  setNum?: Partial<Record<ArtifactSetKey, number>>
  mains?: { sands?: MainStatKey; goblet?: MainStatKey; circlet?: MainStatKey }
}
