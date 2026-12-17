import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useCallback, useMemo } from 'react'

/** A change to the team's Team Optimize settings: edit the draft in place, or return new ones */
export type TeamOptUpdate = (draft: TeamOpt) => TeamOpt | void

/** Only a current replay supplies a measured duration. Manual rotations keep their editable time. */
export function rotationTimeReadout(
  saved: number,
  inventory:
    | Pick<TeamOptResult, 'writtenRotation' | 'rotationTime'>
    | undefined,
  kqmPlayedTime?: number
) {
  const seconds =
    kqmPlayedTime ??
    (inventory?.writtenRotation ? inventory.rotationTime : undefined)
  return { value: seconds ?? saved, played: seconds !== undefined }
}

/**
 * The team's Team Optimize settings (the defaults until something is set: the team only stores
 * them once the user changes something) and their setter.
 */
export function useTeamOpt(teamId: string) {
  const database = useDatabase()
  const stored = useTeam(teamId)?.teamOpt
  const teamOpt = useMemo(
    () =>
      // ("Main stats at +20" is no longer offered: a team that had it on runs without it)
      stored?.assumeMaxMain
        ? { ...stored, assumeMaxMain: false }
        : (stored ?? initTeamOpt()),
    [stored]
  )
  const setTeamOpt = useCallback(
    (update: TeamOptUpdate) =>
      database.teams.set(teamId, (team) => {
        const draft = structuredClone(team.teamOpt ?? initTeamOpt())
        team.teamOpt = update(draft) ?? draft
      }),
    [database, teamId]
  )
  return [teamOpt, setTeamOpt] as const
}

/**
 * What a run's result depends on among the settings: all but how the result is shown (its
 * rotation time) and how hard it was searched for, as JSON with the keys sorted. A result found
 * with another key is out of date.
 */
export function teamOptRunKey(teamOpt: TeamOpt): string {
  const {
    rotationTime: _shownOnly,
    kqm: _kqmOnly,
    fullSearch: _searchOnly,
    ...rest
  } = teamOpt
  // (the Favonius CRIT chances follow the builds, saved again once a result's gear is equipped:
  // the builds' changes are told apart, so equipping the result never outdates it; so do a
  // member's Shimenawa triggers, the rotation's for whatever it wears)
  if (rest.energyCalculator) {
    const { favoniusCrit: _fromBuilds, ...energyCalculator } =
      rest.energyCalculator
    energyCalculator.members = Object.fromEntries(
      Object.entries(energyCalculator.members ?? {}).map(([k, m]) => {
        if (!m) return [k, m]
        const { shimenawaProcs: _fromGear, ...member } = m
        return [k, member]
      })
    )
    return sortedJson({ ...rest, energyCalculator })
  }
  return sortedJson(rest)
}

/** The per-member settings read by the inventory solver outside TeamOpt. */
export function inventoryRequirementsKey(
  database: ArtCharDatabase,
  teamId: string
) {
  const roster = database.teams.get(teamId)?.loadoutData ?? []
  return sortedJson(
    roster.map((datum) => {
      const member = database.teamChars.get(datum?.teamCharId)
      const config = database.optConfigs.get(member?.optConfigId)
      if (!config) return null
      const { mainStatKeys, artSetExclusion, artExclusion, statFilters } =
        config
      return { mainStatKeys, artSetExclusion, artExclusion, statFilters }
    })
  )
}

/**
 * What a result's damage reads outside its settings and gear: each member's level, constellation
 * and talents, and their own switches, bonus stats, infusion, hit mode and reaction; the team's
 * switches. A change since a run is what Recalculate updates its damage for.
 */
export function damageInputsKey(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)
  return sortedJson({
    members: (team?.loadoutData ?? []).map((datum) => {
      const member = database.teamChars.get(datum?.teamCharId)
      if (!member) return null
      const char = database.chars.get(member.key)
      const { conditional, bonusStats, infusionAura, hitMode, reaction } =
        member
      return {
        char: char && {
          level: char.level,
          ascension: char.ascension,
          constellation: char.constellation,
          talent: char.talent,
        },
        conditional,
        bonusStats,
        infusionAura,
        hitMode,
        reaction,
      }
    }),
    conditional: team?.conditional,
    enemyPreset: team?.enemyPreset,
    enemyOverride: team?.enemyOverride,
    fullEnergy: team?.fightSettings?.fullEnergy,
    startHp: team?.fightSettings?.startHp,
    freezeImmune: team?.freezeImmune,
    innateAura: team?.innateAura,
  })
}

/** `teamOptRunKey` for a KQM mode run: the settings it uses (the inventory's are not) */
export function kqmRunKey(teamOpt: TeamOpt): string {
  // (not `keep`: KQM builds every member; its own rotation is `attacks` here, the KQM view's)
  const { attacks, onField, bonusStats, extraBuffsOff, weaponEnergy, kqm } =
    teamOpt
  return sortedJson({
    attacks,
    onField,
    bonusStats,
    extraBuffsOff,
    weaponEnergy,
    kqm: kqm && { ...kqm, attacks: undefined, rotationTime: undefined },
  })
}

/** The settings each tab keeps its own of: the KQM tab's are in `TeamOptKqm` */
const KQM_OWN = [
  'rotationTime',
  'bonusStats',
  'extraBuffsOff',
  'onField',
] as const

/**
 * The KQM tab's settings as the page reads them: its own rotation (`TeamOptKqm.attacks`), its
 * length, extra buffs and on-field member as `attacks`, `rotationTime`, `bonusStats` and
 * `onField`; the rest as they are. Before it has one of its own (not set up yet): Team optimize's.
 */
export function kqmRotationView(teamOpt: TeamOpt): TeamOpt {
  const kqm = teamOpt.kqm
  if (kqm?.attacks === undefined) return teamOpt
  const view: TeamOpt = { ...teamOpt, attacks: kqm.attacks }
  for (const key of KQM_OWN) {
    delete view[key]
    if (kqm[key] !== undefined)
      (view as unknown as Record<string, unknown>)[key] = kqm[key]
  }
  return view
}

/** A team's KQM settings as its KQM tab runs them (`useTeamOpt`, `kqmRotationView`) */
export function kqmRunTeamOpt(stored: TeamOpt | undefined): TeamOpt {
  const teamOpt = stored ?? initTeamOpt()
  return kqmRotationView(
    teamOpt.assumeMaxMain ? { ...teamOpt, assumeMaxMain: false } : teamOpt
  )
}

/**
 * A change made on the KQM tab (`kqmRotationView`): to its own rotation, length, extra buffs and
 * on-field member, the rest as it is; Team optimize's are left alone
 */
export const kqmRotationUpdate =
  (update: TeamOptUpdate): TeamOptUpdate =>
  (teamOpt) => {
    // The setter already cloned the draft. Only an uninitialized tab still shares inventory attacks.
    const view =
      teamOpt.kqm?.attacks === undefined
        ? structuredClone(teamOpt)
        : kqmRotationView(teamOpt)
    const next = update(view) ?? view
    const kqm: TeamOptKqm = {
      ...(next.kqm ?? defaultTeamOptKqm),
      attacks: next.attacks,
    }
    const result: TeamOpt = { ...next, attacks: teamOpt.attacks, kqm }
    for (const key of KQM_OWN) {
      if (next[key] !== undefined)
        (kqm as unknown as Record<string, unknown>)[key] = next[key]
      else delete kqm[key]
      delete result[key]
      if (teamOpt[key] !== undefined)
        (result as unknown as Record<string, unknown>)[key] = teamOpt[key]
    }
    return result
  }

/**
 * The KQM tab's own rotation, set up from Team optimize's the first time (a copy: the two are
 * separate from then on), with its length and on-field member; no extra buffs (KQM's builds are
 * general, not the user's)
 */
export const kqmRotationSetUp: TeamOptUpdate = (teamOpt) => {
  if (teamOpt.kqm?.attacks !== undefined) return
  teamOpt.kqm = {
    ...(teamOpt.kqm ?? defaultTeamOptKqm),
    attacks: structuredClone(teamOpt.attacks),
    ...(teamOpt.rotationTime !== undefined
      ? { rotationTime: teamOpt.rotationTime }
      : {}),
    ...(teamOpt.onField !== undefined ? { onField: teamOpt.onField } : {}),
  }
}

/** JSON with every object's keys sorted: the same settings give the same text */
export function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        )
      : value
  )
}
