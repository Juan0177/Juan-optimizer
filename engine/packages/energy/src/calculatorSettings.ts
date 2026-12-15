import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptEnergyRotationField,
} from '@genshin-optimizer/gi/db'
import { teamOptEnergyRotationFields } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { energySkillConstellation } from './energyCalc'
import { START_BONUS, START_USES } from './kitEnergy'

/** Starting assumptions are visible and editable; skill uses are casts, not damage hits. */
export function defaultEnergyCalculator(
  keys: readonly CharacterKey[],
  rotationTime = 20,
  onField = keys[0],
  /** Per member; absent: KQM's default (`kqmConstellation`) */
  constellations?: Partial<Record<CharacterKey, number>>
): TeamOptEnergyCalculator {
  // (a member no longer in the team: the first one is on the field, so the field times add up)
  const active = keys.includes(onField) ? onField : keys[0]
  return {
    rotationTime,
    clearTime: 90,
    enemyParticles: 9,
    rng: 'safe',
    electroInterval: 0,
    members: Object.fromEntries(
      keys.map((key) => {
        const mode = defaultSkillMode(key, constellations?.[key])
        return [
          key,
          {
            fieldTime:
              keys.length === 1
                ? 100
                : key === active
                  ? 50
                  : 50 / (keys.length - 1),
            burstEvery: energyCalcData[key]?.burstCost === 0 ? 0 : 1,
            skillMode: mode,
            skillUses: START_USES[key] ?? 1,
            secondaryMode: mode,
            secondaryUses: 0,
            catchBy: key,
            funnelShare: 100,
            favoniusProcs: 0,
            weaponEnergyTriggers: 0,
            favoniusCatchBy: key,
            flatEnergy: SKILL_FLAT_ENERGY[key] ?? START_BONUS[key] ?? 0,
          },
        ]
      })
    ),
  }
}

/** The "Constellation N" option for the member's constellation (others are extra uses, like "C2 proc") */
export function defaultSkillMode(key: CharacterKey, constellation?: number) {
  const cons = constellation ?? (getCharStat(key).rarity === 4 ? 6 : 0)
  let mode = 0
  energyCalcData[key]?.skills.forEach((skill, i) => {
    if (
      skill.label.startsWith('Constellation ') &&
      energySkillConstellation(skill.label) <= cons
    )
      mode = i
  })
  return mode
}

/**
 * Upgrades un-edited skill modes to any higher `"Constellation N"` mode unlocked by `constellations`
 * (for ER calculator investment runs without a written rotation; with a written rotation,
 * `withRotationEnergy` already updates skill modes from the simulation).
 */
export function upgradeConstellationModes(
  settings: TeamOptEnergyCalculator,
  keys: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
): TeamOptEnergyCalculator {
  let changed = false
  const members: TeamOptEnergyCalculator['members'] = { ...settings.members }
  for (const key of keys) {
    const member = members[key]
    const cons = constellations[key]
    if (!member || cons === undefined || member.edited?.includes('skillMode'))
      continue
    const mode = defaultSkillMode(key, cons)
    const curLabel = energyCalcData[key]?.skills[member.skillMode]?.label ?? ''
    const nextLabel = energyCalcData[key]?.skills[mode]?.label ?? ''
    if (
      mode !== member.skillMode &&
      nextLabel.startsWith('Constellation ') &&
      (member.skillMode === 0 || curLabel.startsWith('Constellation ')) &&
      energySkillConstellation(nextLabel) > energySkillConstellation(curLabel)
    ) {
      members[key] = { ...member, skillMode: mode }
      changed = true
    }
  }
  return changed ? { ...settings, members } : settings
}

/**
 * Saved calculator settings for the team as it is now: members added since get the starting
 * assumptions (and the field time is shared out again), catchers who left are replaced by the
 * member itself, and a skill option the member's constellation does not have by its default.
 */
export function syncEnergyCalculator(
  keys: readonly CharacterKey[],
  saved: TeamOptEnergyCalculator | undefined,
  rotationTime = 20,
  onField = keys[0],
  constellations?: Partial<Record<CharacterKey, number>>
): TeamOptEnergyCalculator {
  const defaults = defaultEnergyCalculator(
    keys,
    rotationTime,
    onField,
    constellations
  )
  if (!saved) return defaults
  const members: TeamOptEnergyCalculator['members'] = {}
  for (const key of keys) {
    const member = { ...(saved.members[key] ?? defaults.members[key]!) }
    const fallback = defaults.members[key]!
    const skills = energyCalcData[key]?.skills ?? []
    const cons = constellations?.[key]
    const usable = (mode: number) =>
      !!skills[mode] &&
      (cons === undefined ||
        energySkillConstellation(skills[mode].label) <= cons)
    if (!usable(member.skillMode)) member.skillMode = fallback.skillMode
    if (!usable(member.secondaryMode))
      member.secondaryMode = fallback.secondaryMode
    if (member.catchBy && !keys.includes(member.catchBy)) member.catchBy = key
    if (member.favoniusCatchBy && !keys.includes(member.favoniusCatchBy))
      member.favoniusCatchBy = key
    members[key] = member
  }
  const changed =
    keys.some((key) => !saved.members[key]) ||
    Object.keys(saved.members).some(
      (key) => !keys.includes(key as CharacterKey)
    )
  const total = keys.reduce((n, key) => n + members[key]!.fieldTime, 0)
  if (changed && Number.isFinite(total) && Math.abs(total - 100) > 0.1)
    for (const key of keys)
      members[key]!.fieldTime =
        total > 0
          ? (members[key]!.fieldTime / total) * 100
          : defaults.members[key]!.fieldTime
  return { ...saved, members }
}

/**
 * Sets a member's field time and shares the rest of the rotation among the others in proportion
 * to their field time (evenly if they had none), so the team's field time stays 100%.
 */
export function withFieldTime(
  settings: TeamOptEnergyCalculator,
  keys: readonly CharacterKey[],
  key: CharacterKey,
  fieldTime: number
): TeamOptEnergyCalculator {
  const member = settings.members[key]
  if (!member) return settings
  if (!Number.isFinite(fieldTime))
    return {
      ...settings,
      members: { ...settings.members, [key]: { ...member, fieldTime } },
    }
  const others = keys.filter((k) => k !== key && settings.members[k])
  const own = others.length ? Math.max(0, Math.min(100, fieldTime)) : 100
  const oldTotal = others.reduce(
    (n, k) => n + (settings.members[k]!.fieldTime || 0),
    0
  )
  const members = { ...settings.members, [key]: { ...member, fieldTime: own } }
  for (const other of others)
    members[other] = {
      ...settings.members[other]!,
      fieldTime:
        (100 - own) *
        (oldTotal > 0
          ? (settings.members[other]!.fieldTime || 0) / oldTotal
          : 1 / others.length),
    }
  return { ...settings, members }
}

/**
 * Updates one member of an ER calculator state, recording manually edited rotation fields so a
 * written rotation no longer overwrites them, and keeping total field time at 100%.
 */
export function updateEnergyCalcMember(
  previous: TeamOptEnergyCalculator,
  keys: readonly CharacterKey[],
  key: CharacterKey,
  values: Partial<TeamOptEnergyMember>
): TeamOptEnergyCalculator {
  const member = previous.members[key]
  if (!member) return previous
  const { fieldTime, ...rest } = values
  const edited = [
    ...new Set([
      ...(member.edited ?? []),
      ...(Object.keys(values) as TeamOptEnergyRotationField[]).filter((field) =>
        teamOptEnergyRotationFields.includes(field)
      ),
    ]),
  ]
  const next: TeamOptEnergyCalculator = {
    ...previous,
    members: {
      ...previous.members,
      [key]: {
        ...member,
        ...rest,
        ...(edited.length ? { edited } : {}),
      },
    },
  }
  return fieldTime === undefined
    ? next
    : withFieldTime(next, keys, key, fieldTime)
}

/** A member's `fields` given back to the written rotation: no longer set by hand */
export function resetEnergyCalcMember(
  previous: TeamOptEnergyCalculator,
  key: CharacterKey,
  fields: readonly TeamOptEnergyRotationField[]
): TeamOptEnergyCalculator {
  const member = previous.members[key]
  if (!member?.edited?.some((field) => fields.includes(field))) return previous
  const { edited, ...rest } = member
  const kept = edited.filter((field) => !fields.includes(field))
  return {
    ...previous,
    members: {
      ...previous.members,
      [key]: { ...rest, ...(kept.length ? { edited: kept } : {}) },
    },
  }
}

/**
 * Every input given back to the written rotation but a Burst cadence set by hand, which Timed
 * rotation plays (`timedEnergyStatus`)
 */
export function withRotationInputs(
  previous: TeamOptEnergyCalculator,
  keys: readonly CharacterKey[]
): TeamOptEnergyCalculator {
  const members = { ...previous.members }
  for (const key of keys) {
    const member = members[key]
    if (!member) continue
    members[key] = {
      ...member,
      edited: member.edited?.filter((field) => field === 'burstEvery'),
      weaponEnergyTriggers: 0,
    }
  }
  return { ...previous, members, edited: undefined }
}

/**
 * Energy a Skill use restores directly, not from particles (so not scaled by Energy Recharge): the
 * ERC sheet's "bonus non-particle energy" for these, at Skill level 9 (KQM's guides).
 * Durin: entering Confirmation of Purity or Denial of Darkness, once per 6 s (kqmsim's
 * skillEnergy; 33 at level 10).
 */
export const SKILL_FLAT_ENERGY: Partial<Record<CharacterKey, number>> = {
  Durin: 30,
}
