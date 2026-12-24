import {
  zodClampedNumber,
  zodEnum,
  zodEnumWithDefault,
  zodNumberRecord,
  zodNumericLiteralWithDefault,
  zodObject,
  zodString,
  zodTypedRecordWith,
} from '@genshin-optimizer/common/database'
import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  ArtifactSlotKey,
  AscensionKey,
  CharacterKey,
  RefinementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactRarityKeys,
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allAscensionKeys,
  allCharacterKeys,
  allElementWithPhyKeys,
  allMainStatKeys,
  allRefinementKeys,
  allSubstatKeys,
  allWeaponKeys,
  charMaxLevel,
  defaultCharacterAscension,
  defaultCharacterLevel,
  defaultTalentLevel,
  defaultWeaponAscension,
  defaultWeaponLevel,
  substatTypeKeys,
  validateWeaponLevelAsc,
} from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { coreStats, getCharWeaponType } from '@genshin-optimizer/gi/stats'
import { z } from 'zod'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataManager } from '../DataManager'
import type { IGO, ImportResult } from '../exim'
import { cachedArtifact, type ICachedArtifact } from './ArtifactDataManager'
import { sortEntriesBySrcTeamCharId } from './buildUtil'
import {
  defaultInitialWeaponKey,
  type ICachedWeapon,
} from './WeaponDataManager'

const buildTcPieceSchema = z.object({
  setKey: zodEnum(allArtifactSetKeys),
  substats: z
    .array(
      z.object({ key: zodEnum(allSubstatKeys), value: z.number().positive() })
    )
    .max(4),
})
export type BuildTcPiece = z.infer<typeof buildTcPieceSchema>

const buildTcArtifactSlotSchema = z.object({
  level: z.number().int().min(0).max(20).catch(20),
  statKey: zodEnumWithDefault(allMainStatKeys, 'atk'),
  rarity: zodNumericLiteralWithDefault(
    allArtifactRarityKeys,
    5
  ) as z.ZodType<ArtifactRarity>,
  /** The artifact it was made from: its set and own substats (read with `buildTcPieces`) */
  piece: buildTcPieceSchema.optional().catch(undefined),
})
export type BuildTcArtifactSlot = z.infer<typeof buildTcArtifactSlotSchema>

const defaultSlot = (sk: ArtifactSlotKey): BuildTcArtifactSlot => ({
  level: 20,
  rarity: 5,
  statKey: sk === 'flower' ? 'hp' : sk === 'plume' ? 'atk' : 'atk_',
})

const buildTcArtifactSlotsSchema = zodTypedRecordWith(
  allArtifactSlotKeys,
  (sk) => buildTcArtifactSlotSchema.catch(defaultSlot(sk))
)

const buildTcSubstatsSchema = z.object({
  type: zodEnumWithDefault(substatTypeKeys, 'max'),
  stats: zodNumberRecord(allSubstatKeys, 0),
  rarity: zodNumericLiteralWithDefault(
    allArtifactRarityKeys,
    5
  ) as z.ZodType<ArtifactRarity>,
})

const buildTcArtifactSetsSchema = z.preprocess(
  (val) => {
    if (typeof val !== 'object' || val === null) return {}
    const result: Partial<Record<ArtifactSetKey, 1 | 2 | 4>> = {}
    for (const [key, value] of Object.entries(val)) {
      if (
        allArtifactSetKeys.includes(key as ArtifactSetKey) &&
        (value === 1 || value === 2 || value === 4)
      ) {
        result[key as ArtifactSetKey] = value
      }
    }
    return result
  },
  z.record(z.string(), z.number())
) as z.ZodType<Partial<Record<ArtifactSetKey, 1 | 2 | 4>>>

const buildTcArtifactSchema = z.object({
  slots: buildTcArtifactSlotsSchema.catch(
    objKeyMap(allArtifactSlotKeys, defaultSlot)
  ),
  substats: zodObject(buildTcSubstatsSchema.shape).catch({
    type: 'max',
    stats: objKeyMap(allSubstatKeys, () => 0),
    rarity: 5,
  }),
  sets: buildTcArtifactSetsSchema,
})

const talentSchema = z.object({
  auto: zodClampedNumber(1, 15, defaultTalentLevel),
  skill: zodClampedNumber(1, 15, defaultTalentLevel),
  burst: zodClampedNumber(1, 15, defaultTalentLevel),
})

const buildTcCharacterSchema = z
  .object({
    level: zodClampedNumber(1, charMaxLevel, defaultCharacterLevel),
    ascension: zodNumericLiteralWithDefault(
      allAscensionKeys,
      defaultCharacterAscension
    ) as z.ZodType<AscensionKey>,
    constellation: zodClampedNumber(0, 6, 0),
    talent: zodObject(talentSchema.shape).catch({
      auto: defaultTalentLevel,
      skill: defaultTalentLevel,
      burst: defaultTalentLevel,
    }),
  })
  .optional()

const buildTcWeaponSchema = z.object({
  key: zodEnum(allWeaponKeys),
  level: zodClampedNumber(1, 90, defaultWeaponLevel),
  ascension: zodNumericLiteralWithDefault(
    allAscensionKeys,
    defaultWeaponAscension
  ) as z.ZodType<AscensionKey>,
  refinement: zodNumericLiteralWithDefault(
    allRefinementKeys,
    1
  ) as z.ZodType<RefinementKey>,
})
const buildTcWeaponSchemaWithTransform = buildTcWeaponSchema.transform(
  (data) => {
    const rarity = coreStats.weapon.data[data.key]?.rarity
    if (!rarity) throw new Error('Invalid weapon key')
    const { level, ascension } = validateWeaponLevelAsc(
      data.level,
      data.ascension,
      rarity
    )
    return { ...data, level, ascension }
  }
)

const defaultMaxSubstats = () =>
  objKeyMap(
    allSubstatKeys,
    (k) => 6 * (k === 'hp' || k === 'atk' ? 4 : k === 'atk_' ? 2 : 5)
  )

const buildTcOptimizationSchema = z.object({
  distributedSubstats: z.number().int().catch(45),
  maxSubstats: zodNumberRecord(allSubstatKeys, 0).catch(defaultMaxSubstats()),
})

export const directStatKeys = [
  'hp',
  'atk',
  'def',
  'eleMas',
  'critRate_',
  'critDMG_',
  'enerRech_',
  ...allElementWithPhyKeys.map((element) => `${element}_dmg_` as const),
  'heal_',
] as const

export type DirectStatKey = (typeof directStatKeys)[number]
const directStatValues = z.partialRecord(z.enum(directStatKeys), z.number())
export const directStatsSchema = z.object({
  totals: directStatValues,
  adjustments: directStatValues,
})
export type DirectStats = z.infer<typeof directStatsSchema>

export const buildTcOrigins = ['import', 'kqm'] as const

const buildTcSchema = z.object({
  name: zodString('Build(TC) Name'),
  description: zodString(),
  characterKey: zodEnum(allCharacterKeys),
  character: buildTcCharacterSchema,
  /** Its own levels, kept while it is played at its character's (`character` unset) */
  keptCharacter: buildTcCharacterSchema.catch(undefined),
  weapon: buildTcWeaponSchemaWithTransform,
  artifact: zodObject(buildTcArtifactSchema.shape).catch({
    slots: objKeyMap(allArtifactSlotKeys, defaultSlot),
    substats: {
      type: 'max',
      stats: objKeyMap(allSubstatKeys, () => 0),
      rarity: 5,
    },
    sets: {},
  }),
  directStats: directStatsSchema.optional().catch(undefined),
  optimization: zodObject(buildTcOptimizationSchema.shape).catch({
    distributedSubstats: 45,
    maxSubstats: defaultMaxSubstats(),
  }),
  /** Loose reference to the teamChar loadout that created this build. */
  srcTeamCharId: z.string().optional(),
  /** Where it came from when not made here: a team import, or a KQM theorycrafting result */
  origin: z.enum(buildTcOrigins).optional().catch(undefined),
  /** Loose reference to the team that made it (a KQM result's) */
  srcTeamId: z.string().optional().catch(undefined),
})

export type BuildTc = z.infer<typeof buildTcSchema>
export type BuildTcOrigin = (typeof buildTcOrigins)[number]

/** What a theorycraft build is: rolls on artifacts (`tc`) or stat totals typed in (`directStats`) */
export const buildTcKind = (buildTc: Pick<BuildTc, 'directStats'>) =>
  buildTc.directStats ? ('directStats' as const) : ('tc' as const)

export class BuildTcDataManager extends DataManager<
  string,
  'buildTcs',
  BuildTc,
  BuildTc,
  ArtCharDatabase
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'buildTcs')
    for (const key of this.database.storage.keys) {
      if (key.startsWith('buildTc_') && !this.set(key, {}))
        database.storage.remove(key)
    }
  }
  override validate(obj: unknown): BuildTc | undefined {
    const result = buildTcSchema.safeParse(obj)
    if (!result.success) return undefined
    return result.data
  }

  forCharacter(characterKey: CharacterKey): BuildTc[] {
    return this.values.filter((b) => b.characterKey === characterKey)
  }
  entriesForCharacter(
    characterKey: CharacterKey,
    srcTeamCharId?: string
  ): [string, BuildTc][] {
    return sortEntriesBySrcTeamCharId(
      this.entries.filter(([, b]) => b.characterKey === characterKey),
      srcTeamCharId
    )
  }
  newFromBuild(
    characterKey: CharacterKey,
    weapon?: ICachedWeapon,
    arts: Array<ICachedArtifact | undefined> = [],
    srcTeamCharId?: string
  ): string | undefined {
    const buildTc = initCharTC(
      characterKey,
      weapon?.key ?? defaultInitialWeaponKey(getCharWeaponType(characterKey))
    )
    toBuildTc(buildTc, weapon, arts)
    return this.new({
      ...buildTc,
      ...(srcTeamCharId ? { srcTeamCharId } : {}),
    })
  }
  new(data: Partial<BuildTc> & Pick<BuildTc, 'characterKey'>) {
    const id = this.generateKey()
    if (!this.set(id, data)) return ''
    return id
  }
  duplicate(buildTcId: string): string {
    const buildTc = this.get(buildTcId)
    if (!buildTc) return ''
    return this.new(structuredClone(buildTc))
  }
  override remove(key: string, notify?: boolean): BuildTc | undefined {
    const buildTc = super.remove(key, notify)
    this.database.teams.entries.forEach(
      ([teamId, team]) =>
        team.loadoutData?.some(
          (loadoutDatum) =>
            loadoutDatum?.buildTcId === key ||
            loadoutDatum?.compareBuildTcId === key
        ) && this.database.teams.set(teamId, {})
    )
    return buildTc
  }
  export(buildTcId: string): object | undefined {
    const buildTc = this.database.buildTcs.get(buildTcId)
    if (!buildTc) return undefined
    return buildTc
  }
  import(data: object): string {
    const id = this.generateKey()
    if (!this.set(id, data)) return ''
    return id
  }
  override importGOOD(good: IGOOD & IGO, result: ImportResult): void {
    result.buildTcs.beforeImport = this.entries.length
    const buildTcs = good[this.dataKey]
    if (buildTcs && Array.isArray(buildTcs)) {
      result.buildTcs.import = buildTcs.length
    }
    super.importGOOD(good, result)
  }
  override async importGOODAsync(
    good: IGOOD & IGO,
    result: ImportResult,
    onStep?: (done: number, total: number) => Promise<void> | void
  ): Promise<void> {
    result.buildTcs.beforeImport = this.entries.length
    const buildTcs = good[this.dataKey]
    if (buildTcs && Array.isArray(buildTcs))
      result.buildTcs.import = buildTcs.length
    await super.importGOODAsync(good, result, onStep)
  }
}

function initCharTCArtifactSlots(): BuildTc['artifact']['slots'] {
  return objKeyMap(allArtifactSlotKeys, defaultSlot)
}

function initBuildTcOptimizationMaxSubstats(): BuildTc['optimization']['maxSubstats'] {
  return defaultMaxSubstats()
}

export function initCharTC(
  characterKey: CharacterKey,
  weaponKey: WeaponKey
): BuildTc {
  return {
    name: 'Build(TC) Name',
    description: '',
    characterKey,
    weapon: {
      key: weaponKey,
      level: defaultWeaponLevel,
      ascension: defaultWeaponAscension,
      refinement: 1,
    },
    artifact: {
      slots: initCharTCArtifactSlots(),
      substats: {
        type: 'max',
        stats: objKeyMap(allSubstatKeys, () => 0),
        rarity: 5,
      },
      sets: {},
    },
    optimization: {
      distributedSubstats: 45,
      maxSubstats: initBuildTcOptimizationMaxSubstats(),
    },
  }
}

export function toBuildTc(
  charTC: BuildTc,
  eWeapon: ICachedWeapon | undefined = undefined,
  artifacts: Array<ICachedArtifact | undefined> = []
) {
  if (eWeapon) {
    charTC.weapon.key = eWeapon.key
    charTC.weapon.level = eWeapon.level
    charTC.weapon.ascension = eWeapon.ascension
    charTC.weapon.refinement = eWeapon.refinement
  }

  const oldType = charTC.artifact.substats.type
  charTC.artifact.substats.type = oldType
  charTC.artifact.slots = initCharTCArtifactSlots()
  charTC.artifact.substats.stats = objKeyMap(allSubstatKeys, () => 0)
  const sets: Partial<Record<ArtifactSetKey, number>> = {}
  artifacts.forEach((art) => {
    if (!art) return
    const { slotKey, setKey, substats, mainStatKey, level, rarity } = art
    charTC.artifact.slots[slotKey] = {
      level,
      statKey: mainStatKey,
      rarity,
      piece: {
        setKey,
        substats: substats.flatMap(({ key, value }) =>
          key && value ? [{ key, value }] : []
        ),
      },
    }
    sets[setKey] = (sets[setKey] ?? 0) + 1
    substats.forEach((substat) => {
      if (substat.key)
        charTC.artifact.substats.stats[substat.key] =
          (charTC.artifact.substats.stats[substat.key] ?? 0) +
          substat.accurateValue
    })
  })
  charTC.artifact.sets = countedSets(sets)
  return charTC
}

/** How many pieces of each set count for its effects: 4, 2, or 1 where that has one */
function countedSets(
  pieces: Partial<Record<ArtifactSetKey, number>>
): BuildTc['artifact']['sets'] {
  const counted: BuildTc['artifact']['sets'] = {}
  for (const [key, n] of Object.entries(pieces) as [ArtifactSetKey, number][])
    if (n >= 4) counted[key] = 4
    else if (n >= 2) counted[key] = 2
    else if (n === 1 && key.startsWith('PrayersFor')) counted[key] = 1
  return counted
}

/**
 * The artifacts a theorycraft build was made from, each with its own substats: as long as they
 * still add up to the build's substats (none once those are edited, nor for a build that came with
 * their sums only). Their sets are left out where the build's were changed.
 */
export function buildTcPieces({
  slots,
  substats: { stats },
  sets,
}: BuildTc['artifact']):
  | Partial<
      Record<
        ArtifactSlotKey,
        Partial<BuildTcPiece> & Pick<BuildTcPiece, 'substats'>
      >
    >
  | undefined {
  const known = allArtifactSlotKeys.flatMap((slotKey) => {
    const { piece, ...slot } = slots[slotKey]
    return piece ? [{ slotKey, slot, piece }] : []
  })
  if (!known.length) return undefined
  const left = { ...stats }
  const setNum: Partial<Record<ArtifactSetKey, number>> = {}
  for (const { slotKey, slot, piece } of known) {
    if (piece.substats.some(({ key }) => key === slot.statKey)) return undefined
    setNum[piece.setKey] = (setNum[piece.setKey] ?? 0) + 1
    const { artifact } = cachedArtifact(
      {
        ...piece,
        slotKey,
        level: slot.level,
        rarity: slot.rarity,
        mainStatKey: slot.statKey,
        location: '',
        lock: false,
      },
      ''
    )
    for (const { key, accurateValue } of artifact.substats)
      if (key) left[key] = (left[key] ?? 0) - accurateValue
  }
  if (
    allSubstatKeys.some(
      (key) => Math.abs(left[key] ?? 0) > (key.endsWith('_') ? 0.1 : 1)
    )
  )
    return undefined
  const counted = countedSets(setNum)
  const sameSets =
    Object.keys(counted).length === Object.keys(sets).length &&
    Object.entries(counted).every(
      ([key, n]) => sets[key as ArtifactSetKey] === n
    )
  return Object.fromEntries(
    known.map(({ slotKey, piece }) => [
      slotKey,
      sameSets ? piece : { substats: piece.substats },
    ])
  )
}
