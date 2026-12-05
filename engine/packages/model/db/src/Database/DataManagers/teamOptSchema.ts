import {
  zodBoolean,
  zodClampedNumber,
  zodEnumWithDefault,
  zodFilteredArray,
} from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  CharacterKey,
  LocationCharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allAdditiveReactions,
  allAmpReactionKeys,
  allArtifactSetKeys,
  allCharacterKeys,
  allElementWithPhyKeys,
  allInfusionAuraElementKeys,
  allLocationCharacterKeys,
  allMultiOptHitModeKeys,
  allWeaponKeys,
  defaultOptArtifactLevel,
} from '@genshin-optimizer/gi/consts'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import { allInputPremodKeys } from '@genshin-optimizer/gi/wr-types'
import { z } from 'zod'
import { validateTeamEnemy } from './TeamEnemy'
import { energyTimelineSchema } from './TeamEnergyTimeline'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffLimit,
  TeamOptBuffState,
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from './TeamOpt'
import {
  kqmStandardFromRolls,
  kqmStandardValue,
  TEAM_OPT_MAX_ATTACKS,
  teamOptEnergyRotationFields,
} from './TeamOpt'

const reactionKeys = [...allAmpReactionKeys, ...allAdditiveReactions] as const

const ownerKeys = [...allCharacterKeys, 'team'] as const

const buffLimitSchema = z.object({
  owner: z.enum(ownerKeys as unknown as [string, ...string[]]),
  path: z.array(z.string()).min(1).max(6),
  hits: z.number().finite().min(0),
})

/** Bonus stats with valid keys and finite values; undefined when none */
function cleanBonusStats(
  val: unknown
): Partial<Record<InputPremodKey, number>> | undefined {
  if (typeof val !== 'object' || val === null) return undefined
  const result: Partial<Record<InputPremodKey, number>> = {}
  for (const [key, value] of Object.entries(val))
    if (
      allInputPremodKeys.includes(key as InputPremodKey) &&
      typeof value === 'number' &&
      Number.isFinite(value)
    )
      result[key as InputPremodKey] = value
  return Object.keys(result).length ? result : undefined
}

const bonusStatsSchema = z.preprocess(
  cleanBonusStats,
  z.record(z.string(), z.number()).optional()
) as z.ZodType<Partial<Record<InputPremodKey, number>> | undefined>

const buffStateSchema = z.object({
  owner: z.enum(ownerKeys),
  path: z.array(z.string()).min(1).max(6),
  value: z.string().min(1).max(60),
})

/** A state that may be '' (off), as an attack's states, snapshots and contributors keep them */
const offOrBuffStateSchema = buffStateSchema.extend({
  value: z.string().max(60),
})

const attackSchema = z.object({
  path: z.array(z.string()).min(1).max(6),
  hits: z.number().finite().min(0).catch(1),
  hitMode: zodEnumWithDefault(allMultiOptHitModeKeys, 'avgHit'),
  element: z.enum(allElementWithPhyKeys).optional().catch(undefined),
  reaction: z.enum(reactionKeys).optional().catch(undefined),
  infusionAura: z.enum(allInfusionAuraElementKeys).optional().catch(undefined),
  bonusStats: bonusStatsSchema.catch(undefined),
  talentMultiplier: z
    .number()
    .finite()
    .min(0)
    .max(100)
    .optional()
    .catch(undefined),
  reactionContributors: z
    .array(z.enum(allCharacterKeys))
    .min(1)
    .max(4)
    .optional()
    .catch(undefined),
  reactionContributorStates: z
    .partialRecord(
      z.enum(allCharacterKeys),
      z.array(offOrBuffStateSchema).max(300)
    )
    .optional()
    .catch(undefined),
  healing: z
    .array(
      z.object({
        path: z.array(z.string()).min(1).max(6),
        count: z.number().finite().positive().max(100),
      })
    )
    .max(20)
    .optional()
    .catch(undefined),
  statSnapshots: z
    .array(
      z.object({
        stat: z.enum(allInputPremodKeys),
        characterKey: z.enum(allCharacterKeys).optional(),
        recipient: z.enum(allCharacterKeys).optional(),
        path: z.array(z.string()).min(2).max(7),
        level: z.literal('total').optional(),
        buff: buffStateSchema.omit({ value: true }).optional(),
        onField: z.enum(allCharacterKeys),
        states: z.array(offOrBuffStateSchema).max(300),
      })
    )
    // (a shared reaction's four contributors each take the owners' snapshots of the buffs on them)
    .max(64)
    .optional()
    .catch(undefined),
  limits: z
    .array(z.unknown())
    .optional()
    .catch(undefined)
    .transform((limits) => {
      const valid = (limits ?? []).flatMap((limit) => {
        const parsed = buffLimitSchema.safeParse(limit)
        return parsed.success ? [parsed.data as TeamOptBuffLimit] : []
      })
      return valid.length ? valid : undefined
    }),
  states: z
    .array(z.unknown())
    .optional()
    .catch(undefined)
    .transform((states) => {
      const valid = (states ?? []).flatMap((state) => {
        // (an empty state pins a conditional off for these hits, as the kits play it)
        const parsed = offOrBuffStateSchema.safeParse(state)
        return parsed.success ? [parsed.data as TeamOptBuffState] : []
      })
      return valid.length ? valid : undefined
    }),
  onField: z.enum(allCharacterKeys).optional().catch(undefined),
  description: z.string().max(500).optional().catch(undefined),
})

const energyMemberSchema = z.object({
  fieldTime: z.number().finite().min(0).max(100),
  burstEvery: z.number().finite().min(0),
  // (an option of the member's skills: the calculator checks it against them, e.g. Flins has 4)
  skillMode: z.number().int().min(0),
  skillUses: z.number().finite().min(0),
  secondaryMode: z.number().int().min(0),
  secondaryUses: z.number().finite().min(0),
  catchBy: z.enum(allCharacterKeys).optional(),
  funnelShare: z.number().finite().min(0).max(100),
  favoniusProcs: z.number().finite().min(0),
  weaponEnergyTriggers: z.number().finite().min(0).default(0),
  weaponTriggers: z
    .partialRecord(z.enum(allWeaponKeys), z.number().finite().min(0))
    .optional()
    .catch(undefined),
  favoniusCatchBy: z.enum(allCharacterKeys).optional(),
  flatEnergy: z.number().finite(),
  turretParticles: z.number().finite().min(0).optional().catch(undefined),
  scaledEnergy: z
    .partialRecord(z.enum(allCharacterKeys), z.number().finite().min(0))
    .optional()
    .catch(undefined),
  catchShares: z
    .partialRecord(z.enum(allCharacterKeys), z.number().finite().min(0))
    .optional()
    .catch(undefined),
  turretCatchShares: z
    .partialRecord(z.enum(allCharacterKeys), z.number().finite().min(0))
    .optional()
    .catch(undefined),
  favoniusCatchShares: z
    .partialRecord(z.enum(allCharacterKeys), z.number().finite().min(0))
    .optional()
    .catch(undefined),
  edited: z
    .array(z.enum(teamOptEnergyRotationFields))
    .optional()
    .catch(undefined),
})

const energyCalculatorSchema = z.object({
  method: z.enum(['average', 'timed']).optional().catch(undefined),
  rotationTime: z.number().finite().positive(),
  clearTime: z.number().finite().positive(),
  enemyParticles: z.number().finite().min(0),
  rng: z.enum(['average', 'safe', 'worst']),
  electroInterval: z.number().finite().min(0),
  nightsoulBursts: z.number().finite().min(0).optional().catch(undefined),
  timeline: energyTimelineSchema.optional().catch(undefined),
  opening: z
    .array(
      z.object({
        characterKey: z.enum(allCharacterKeys),
        castTime: z.number().finite().nonnegative(),
        seconds: z.number().finite().nonnegative(),
        cost: z.number().finite().positive(),
        electroInterval: z.number().finite().nonnegative(),
        nightsoulBursts: z.number().finite().nonnegative().optional(),
        members: z.partialRecord(z.enum(allCharacterKeys), energyMemberSchema),
        burstRefundTicks: z
          .partialRecord(
            z.enum(allCharacterKeys),
            z.number().int().nonnegative()
          )
          .optional(),
      })
    )
    .optional()
    .catch(undefined),
  edited: z
    .array(z.enum(['electroInterval']))
    .optional()
    .catch(undefined),
  members: z.record(z.string(), z.unknown()).transform((record) => {
    const result: TeamOptEnergyCalculator['members'] = {}
    for (const [key, value] of Object.entries(record)) {
      const member = energyMemberSchema.safeParse(value)
      if (allCharacterKeys.includes(key as CharacterKey) && member.success)
        result[key as CharacterKey] = member.data
    }
    return result
  }),
})

const attacksSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((record) => {
    const result: Partial<Record<CharacterKey, TeamOptAttack[]>> = {}
    for (const [key, attacks] of Object.entries(record)) {
      if (!allCharacterKeys.includes(key as CharacterKey)) continue
      if (!Array.isArray(attacks)) continue
      result[key as CharacterKey] = attacks
        .flatMap((attack) => {
          const parsed = attackSchema.safeParse(attack)
          return parsed.success ? [stripUndefined(parsed.data)] : []
        })
        .slice(0, TEAM_OPT_MAX_ATTACKS)
    }
    return result
  })

const teamBonusStatsSchema = z
  .unknown()
  .optional()
  .transform((record) => {
    if (typeof record !== 'object' || record === null) return undefined
    const result: NonNullable<TeamOpt['bonusStats']> = {}
    for (const [key, stats] of Object.entries(record)) {
      if (key !== 'team' && !allCharacterKeys.includes(key as CharacterKey))
        continue
      const cleaned = cleanBonusStats(stats)
      if (cleaned) result[key as CharacterKey | 'team'] = cleaned
    }
    return Object.keys(result).length ? result : undefined
  })

const teamOptSchema = z.object({
  attacks: attacksSchema,
  keep: zodFilteredArray(allCharacterKeys, []),
  useOtherChars: zodBoolean(false),
  // (absent when empty: a result found before the list existed is not "found with other settings")
  excludedLocations: z
    .array(z.unknown())
    .optional()
    .catch(undefined)
    .transform((keys) => {
      const valid = [
        ...new Set(
          (keys ?? []).filter((key): key is LocationCharacterKey =>
            allLocationCharacterKeys.includes(key as LocationCharacterKey)
          )
        ),
      ]
      return valid.length ? valid : undefined
    }),
  useExcludedArts: zodBoolean(false),
  excludedArts: z
    .array(z.unknown())
    .catch([])
    .transform((ids) => [
      ...new Set(ids.filter((id): id is string => typeof id === 'string')),
    ]),
  levelLow: zodClampedNumber(0, 20, defaultOptArtifactLevel),
  levelHigh: zodClampedNumber(0, 20, defaultOptArtifactLevel),
  assumeMaxMain: zodBoolean(false),
  optimizeWeapons: zodBoolean(false),
  weaponEnergy: z
    .record(z.string(), z.unknown())
    .catch({})
    .transform((record) => {
      const result: Record<string, Partial<Record<CharacterKey, number>>> = {}
      for (const [id, perMember] of Object.entries(record)) {
        if (typeof perMember !== 'object' || perMember === null) continue
        const values: Partial<Record<CharacterKey, number>> = {}
        for (const [key, value] of Object.entries(perMember))
          if (
            allCharacterKeys.includes(key as CharacterKey) &&
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value > 0
          )
            values[key as CharacterKey] = Math.min(value, 500)
        if (Object.keys(values).length) result[id] = values
      }
      return result
    }),
  excludedWeapons: z
    .array(z.unknown())
    .catch([])
    .transform((ids) => [
      ...new Set(ids.filter((id): id is string => typeof id === 'string')),
    ]),
  // (absent when empty: a result found before this field existed is not "found with other settings")
  includedWeapons: z
    .array(z.unknown())
    .optional()
    .catch(undefined)
    .transform((ids) => {
      if (!ids) return undefined
      const valid = [
        ...new Set(ids.filter((id): id is string => typeof id === 'string')),
      ]
      return valid.length ? valid : undefined
    }),
  // (absent when empty: a result found before the map existed is not "found with other settings")
  excludedWeaponMembers: z
    .unknown()
    .optional()
    .transform((record) => {
      if (typeof record !== 'object' || record === null) return undefined
      const result: Record<string, CharacterKey[]> = {}
      for (const [id, keys] of Object.entries(
        record as Record<string, unknown>
      )) {
        if (!Array.isArray(keys)) continue
        const valid = [
          ...new Set(
            keys.filter((k): k is CharacterKey =>
              allCharacterKeys.includes(k as CharacterKey)
            )
          ),
        ]
        if (valid.length) result[id] = valid
      }
      return Object.keys(result).length ? result : undefined
    }),
  onField: z.enum(allCharacterKeys).optional().catch(undefined),
  rotationTime: z
    .number()
    .finite()
    .positive()
    .max(600)
    .optional()
    .catch(undefined),
  topN: z.number().int().min(2).max(5).optional().catch(undefined),
  fullSearch: z.boolean().optional().catch(undefined),
  shareWeapons: z.boolean().optional().catch(undefined),
  energySource: z.enum(['manual', 'calculator']).optional().catch(undefined),
  energyCalculator: energyCalculatorSchema.optional().catch(undefined),
  energyRotation: z.string().optional().catch(undefined),
  kqm: z
    .object({
      attacks: z
        .unknown()
        .optional()
        .transform((v) =>
          v === undefined ? undefined : attacksSchema.parse(v)
        ),
      rotationTime: z
        .number()
        .finite()
        .positive()
        .max(600)
        .optional()
        .catch(undefined),
      bonusStats: teamBonusStatsSchema,
      onField: z.enum(allCharacterKeys).optional().catch(undefined),
      teamConditional: z
        .unknown()
        .optional()
        .transform((value) => {
          if (!value || typeof value !== 'object') return undefined
          const strings = (record: unknown) => {
            const out: Record<string, string> = {}
            if (record && typeof record === 'object')
              for (const [k, v] of Object.entries(
                record as Record<string, unknown>
              ))
                if (typeof v === 'string' && v.length <= 40) out[k] = v
            return out
          }
          const { resonance, reaction } = value as Record<string, unknown>
          return { resonance: strings(resonance), reaction: strings(reaction) }
        }),
      enemy: z.unknown().optional().transform(validateTeamEnemy),
      refinement5: z.number().int().min(1).max(5).catch(1),
      refinement4: z.number().int().min(1).max(5).catch(5),
      refinementBp: z.number().int().min(1).max(5).optional().catch(undefined),
      refinementStandard4: z
        .number()
        .int()
        .min(1)
        .max(5)
        .optional()
        .catch(undefined),
      compareRefinements: z
        .record(z.string(), z.array(z.number().int().min(1).max(5)))
        .optional()
        .catch(undefined)
        .transform((record): TeamOptKqm['compareRefinements'] => {
          if (!record) return undefined
          const groups = ['bp', 'wish4', 'standard4', 'standard5', 'wish5']
          const kept = Object.fromEntries(
            Object.entries(record).flatMap(([group, list]) => {
              const unique = [...new Set(list)].sort((a, b) => a - b)
              return groups.includes(group) && unique.length > 1
                ? [[group, unique]]
                : []
            })
          )
          return Object.keys(kept).length ? kept : undefined
        }),
      refinementStandard5: z
        .number()
        .int()
        .min(1)
        .max(5)
        .optional()
        .catch(undefined),
      weaponList: z.literal(2).optional().catch(undefined),
      talents: z
        .union([z.literal(9), z.literal(10)])
        .optional()
        .catch(undefined),
      fullSearch: z.boolean().optional().catch(undefined),
      standard: z
        .unknown()
        .optional()
        .transform((value) => kqmStandardValue(value)),
      memberStandards: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['memberStandards']> = {}
          for (const [key, value] of Object.entries(record))
            if (
              allCharacterKeys.includes(key as CharacterKey) &&
              kqmStandardValue(value) !== undefined
            )
              result[key as CharacterKey] = kqmStandardValue(value)!
          return Object.keys(result).length ? result : undefined
        }),
      // (before the tiers: a number of placed rolls, read as the nearest tier)
      rolls: z.unknown().optional(),
      memberRolls: z.unknown().optional(),
      energySource: z
        .enum(['manual', 'calculator'])
        .optional()
        .catch(undefined),
      energyCalculator: energyCalculatorSchema.optional().catch(undefined),
      energyRotation: z.string().optional().catch(undefined),
      energyRecharge: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['energyRecharge']> = {}
          for (const [key, value] of Object.entries(record))
            if (
              allCharacterKeys.includes(key as CharacterKey) &&
              typeof value === 'number' &&
              Number.isFinite(value) &&
              value >= 100
            )
              result[key as CharacterKey] = value
          return Object.keys(result).length ? result : undefined
        }),
      constellations: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['constellations']> = {}
          for (const [key, value] of Object.entries(record))
            if (
              allCharacterKeys.includes(key as CharacterKey) &&
              Number.isInteger(value) &&
              (value as number) >= 0 &&
              (value as number) <= 6
            )
              result[key as CharacterKey] = value as number
          return Object.keys(result).length ? result : undefined
        }),
      excludedWeapons: z
        .array(z.unknown())
        .optional()
        .catch(undefined)
        .transform((keys) =>
          keys
            ? [...new Set(keys)].filter((k): k is WeaponKey =>
                allWeaponKeys.includes(k as WeaponKey)
              )
            : undefined
        ),
      excludedWeaponMembers: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['excludedWeaponMembers']> = {}
          for (const [key, keys] of Object.entries(
            record as Record<string, unknown>
          )) {
            if (!allWeaponKeys.includes(key as WeaponKey)) continue
            if (!Array.isArray(keys)) continue
            const valid = [
              ...new Set(
                keys.filter((k): k is CharacterKey =>
                  allCharacterKeys.includes(k as CharacterKey)
                )
              ),
            ]
            if (valid.length) result[key as WeaponKey] = valid
          }
          return Object.keys(result).length ? result : undefined
        }),
      excludedSets: z
        .array(z.unknown())
        .optional()
        .catch(undefined)
        .transform((keys) => {
          const kept = [...new Set(keys ?? [])].filter(
            (k): k is ArtifactSetKey =>
              allArtifactSetKeys.includes(k as ArtifactSetKey)
          )
          return kept.length ? kept : undefined
        }),
      refinements: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['refinements']> = {}
          for (const [key, r] of Object.entries(
            record as Record<string, unknown>
          ))
            if (
              allWeaponKeys.includes(key as WeaponKey) &&
              typeof r === 'number' &&
              Number.isInteger(r) &&
              r >= 1 &&
              r <= 5
            )
              result[key as WeaponKey] = r
          return Object.keys(result).length ? result : undefined
        }),
      signature: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['signature']> = {}
          for (const [ck, r] of Object.entries(record))
            if (
              allCharacterKeys.includes(ck as CharacterKey) &&
              typeof r === 'number' &&
              Number.isInteger(r) &&
              r >= 0 &&
              r <= 5
            )
              result[ck as CharacterKey] = r
          return Object.keys(result).length ? result : undefined
        }),
      keepTeammates: z.literal(true).optional().catch(undefined),
      lockedWeapons: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['lockedWeapons']> = {}
          for (const [ck, key] of Object.entries(record))
            if (
              allCharacterKeys.includes(ck as CharacterKey) &&
              allWeaponKeys.includes(key as WeaponKey)
            )
              result[ck as CharacterKey] = key as WeaponKey
          return Object.keys(result).length ? result : undefined
        }),
      weaponEnergy: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['weaponEnergy']> = {}
          for (const [key, perMember] of Object.entries(record)) {
            if (!allWeaponKeys.includes(key as WeaponKey)) continue
            if (typeof perMember !== 'object' || perMember === null) continue
            const values: Partial<Record<CharacterKey, number>> = {}
            for (const [ck, v] of Object.entries(
              perMember as Record<string, unknown>
            ))
              if (
                allCharacterKeys.includes(ck as CharacterKey) &&
                typeof v === 'number' &&
                Number.isFinite(v) &&
                v >= 0
              )
                values[ck as CharacterKey] = Math.min(v, 500)
            if (Object.keys(values).length) result[key as WeaponKey] = values
          }
          return Object.keys(result).length ? result : undefined
        }),
      passives: z
        .unknown()
        .optional()
        .transform((record) => {
          if (typeof record !== 'object' || record === null) return undefined
          const result: NonNullable<TeamOptKqm['passives']> = {}
          for (const [ck, items] of Object.entries(record)) {
            if (!allCharacterKeys.includes(ck as CharacterKey)) continue
            if (typeof items !== 'object' || items === null) continue
            const kept: Record<string, Record<string, string>> = {}
            for (const [item, conds] of Object.entries(
              items as Record<string, unknown>
            )) {
              if (typeof conds !== 'object' || conds === null) continue
              const values: Record<string, string> = {}
              for (const [cond, v] of Object.entries(
                conds as Record<string, unknown>
              ))
                if (typeof v === 'string' && v.length <= 40) values[cond] = v
              if (Object.keys(values).length) kept[item] = values
            }
            if (Object.keys(kept).length) result[ck as CharacterKey] = kept
          }
          return Object.keys(result).length ? result : undefined
        }),
    })
    .optional()
    .catch(undefined)
    .transform((kqm) => {
      if (!kqm) return kqm
      const { rolls, memberRolls, ...rest } = kqm
      const standard = rest.standard ?? kqmStandardFromRolls(rolls)
      let memberStandards = rest.memberStandards
      if (!memberStandards && typeof memberRolls === 'object' && memberRolls) {
        const result: NonNullable<TeamOptKqm['memberStandards']> = {}
        for (const [key, value] of Object.entries(memberRolls)) {
          const member = kqmStandardFromRolls(value)
          if (allCharacterKeys.includes(key as CharacterKey) && member)
            result[key as CharacterKey] = member
        }
        if (Object.keys(result).length) memberStandards = result
      }
      return stripUndefined({
        ...rest,
        standard: standard === 'kqms' ? undefined : standard,
        memberStandards,
      }) as TeamOptKqm
    }),
  bonusStats: teamBonusStatsSchema,
})

/** Optional fields are left out rather than stored as `undefined` */
function stripUndefined<T extends object>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  ) as T
}

/** A team's `teamOpt`, cleaned up; `undefined` when it is not an object at all */
export function validateTeamOpt(teamOpt: unknown): TeamOpt | undefined {
  if (typeof teamOpt !== 'object' || teamOpt === null) return undefined
  const result = teamOptSchema.safeParse(teamOpt)
  if (!result.success) return undefined
  return settled(result.data)
}

function settled({
  levelLow,
  levelHigh,
  ...rest
}: z.infer<typeof teamOptSchema>): TeamOpt {
  return stripUndefined({
    ...rest,
    levelLow: Math.min(levelLow, levelHigh),
    levelHigh: Math.max(levelLow, levelHigh),
  }) as TeamOpt
}

/** The JSON of a validated (frozen) field's value, kept: the next write compares with it */
const fieldJsonCache = new WeakMap<object, string>()
const fieldJson = (value: unknown) => {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)
  let json = fieldJsonCache.get(value)
  if (json === undefined)
    fieldJsonCache.set(value, (json = JSON.stringify(value)))
  return json
}

/**
 * `validateTeamOpt` of a `teamOpt` written over `previous` (validated): a field the same as there
 * keeps its validated value, only the others are parsed again, so a write that changes a setting
 * neither re-parses nor re-serializes the hundreds of attacks; `previous` itself when nothing changed
 */
export function validateTeamOptFrom(
  teamOpt: unknown,
  previous: TeamOpt
): TeamOpt | undefined {
  if (teamOpt === previous) return previous
  if (typeof teamOpt !== 'object' || teamOpt === null) return undefined
  const raw = teamOpt as Record<string, unknown>
  const before = previous as unknown as Record<string, unknown>
  const shape = teamOptSchema.shape as Record<string, z.ZodType>
  const data: Record<string, unknown> = {}
  let changed = false
  for (const [key, field] of Object.entries(shape)) {
    const value = raw[key]
    if (value === before[key] || fieldJson(value) === fieldJson(before[key])) {
      data[key] = before[key]
      continue
    }
    const parsed = field.safeParse(value)
    if (!parsed.success) return validateTeamOpt(teamOpt)
    data[key] = parsed.data
    changed = true
  }
  return changed ? settled(data as z.infer<typeof teamOptSchema>) : previous
}
