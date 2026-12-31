import { filledWeaponTriggers } from '@genshin-optimizer/engine/energy'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type { RotationPace } from '@genshin-optimizer/engine/team'
import { countedSwitches } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  Team,
  TeamEnergyTrace,
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffRef,
  TeamOptEnergyMember,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import {
  defaultTeamOptKqm,
  initTeamOpt,
  teamOptEnergyRotationFields,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { startTransition, useCallback, useMemo } from 'react'
import { shownLength } from './rotationLength'

/** A change to the team's Team Optimize settings: edit the draft in place, or return new ones */
export type TeamOptUpdate = (draft: TeamOpt) => TeamOpt | void

/**
 * Saves a change to them. `byItself`: one the page makes, not the player (figures worked out again,
 * a default filled in): the team doesn't count as edited
 */
export type SetTeamOpt = (update: TeamOptUpdate, byItself?: boolean) => void

/** Only a current replay supplies a measured duration. Manual rotations keep their editable time. */
export function rotationTimeReadout(
  saved: number,
  inventory:
    | Pick<TeamOptResult, 'writtenRotation' | 'rotationTime'>
    | undefined,
  kqmPlayedTime?: number,
  pace?: RotationPace
) {
  const seconds =
    kqmPlayedTime ??
    (inventory?.writtenRotation ? inventory.rotationTime : undefined)
  return {
    value: shownLength(seconds ?? saved, pace),
    // (counted from the start it is measured: no length typed in is every rotation's)
    played: seconds !== undefined || !!pace,
    pace,
  }
}

/**
 * The settings as the team's own artifacts are read with: at the levels they have. Counting them as
 * leveled (`assumeMaxMain`) is for a run and its result.
 */
const atOwnLevels = (teamOpt: TeamOpt): TeamOpt =>
  teamOpt.assumeMaxMain ? { ...teamOpt, assumeMaxMain: false } : teamOpt

/**
 * The team's Team Optimize settings (the defaults until something is set: the team only stores
 * them once the user changes something), their setter, and the settings as a run takes them.
 */
export function useTeamOpt(teamId: string) {
  const database = useDatabase()
  const stored = useTeam(teamId, (team) => team?.teamOpt)
  const runTeamOpt = useMemo(() => stored ?? initTeamOpt(), [stored])
  const teamOpt = useMemo(() => atOwnLevels(runTeamOpt), [runTeamOpt])
  const setTeamOpt = useCallback<SetTeamOpt>(
    (update, byItself) => {
      const save = (team: Team) => {
        const draft = structuredClone(team.teamOpt ?? initTeamOpt())
        team.teamOpt = update(draft) ?? draft
      }
      // (nobody waits for what the page fills in by itself: it is drawn without blocking)
      if (byItself)
        startTransition(() => database.teams.initializeSettings(teamId, save))
      else database.teams.set(teamId, save)
    },
    [database, teamId]
  )
  return [teamOpt, setTeamOpt, runTeamOpt] as const
}

/**
 * Whether a result found with `run`'s settings is up to date for `now` (`teamOptRunKey`). One found
 * before the rotation kept the buffs it times is compared without its attacks' buff states: the
 * same rotation, played again since, lists more of them. `sameRotation`: the run played the
 * rotation written now, so what follows from it and the gear says nothing (equipping the result
 * plays it again): only what is set by hand is compared.
 */
export function sameRunSettings(
  run: TeamOpt,
  now: TeamOpt,
  sameRotation = false
): boolean {
  if (sameRotation)
    return teamOptRunKey(setByHand(run)) === teamOptRunKey(setByHand(now))
  if (teamOptRunKey(run) === teamOptRunKey(now)) return true
  if (run.rotationBuffs || !now.rotationBuffs) return false
  const plain = (teamOpt: TeamOpt) =>
    teamOptRunKey({
      ...teamOpt,
      attacks: Object.fromEntries(
        Object.entries(teamOpt.attacks).map(([key, list]) => [
          key,
          list?.map(
            ({
              states: _states,
              limits: _limits,
              statSnapshots: _snapshots,
              reactionContributorStates: _contributors,
              ...attack
            }): TeamOptAttack => attack
          ),
        ])
      ),
    })
  return plain(run) === plain(now)
}

/** The settings without what a written rotation fills in: its attacks and its Energy as played */
export function setByHand(teamOpt: TeamOpt): TeamOpt {
  const { energyCalculator, ...settings } = teamOpt
  if (!energyCalculator) return { ...settings, attacks: {} }
  const {
    timeline: _timeline,
    opening: _opening,
    nightsoulBursts: _nightsoulBursts,
    electroInterval,
    ...calculator
  } = energyCalculator
  return {
    ...settings,
    attacks: {},
    energyCalculator: {
      ...calculator,
      rotationTime: 0,
      electroInterval: calculator.edited?.includes('electroInterval')
        ? electroInterval
        : 0,
      members: Object.fromEntries(
        Object.entries(calculator.members).map(([key, member]) => {
          const set: Partial<TeamOptEnergyMember> = { ...member }
          for (const field of teamOptEnergyRotationFields)
            if (!member.edited?.includes(field)) delete set[field]
          if (
            member.weaponEnergyTriggers ===
            filledWeaponTriggers(key as CharacterKey, member.weaponTriggers)
          )
            set.weaponEnergyTriggers = 0
          return [key, set as TeamOptEnergyMember]
        })
      ),
    },
  }
}

const withoutDrains = (trace: TeamEnergyTrace): TeamEnergyTrace => ({
  ...trace,
  events: trace.events.filter((event) => event.kind !== 'setDrain'),
})

/**
 * What a run's result depends on among the settings: all but how the result is shown (its
 * rotation time), as JSON with the keys sorted. A result found with another key is out of date.
 */
export function teamOptRunKey(teamOpt: TeamOpt): string {
  const {
    rotationTime: _shownOnly,
    kqm: _kqmOnly,
    // (each attack lists the ones that are on)
    rotationBuffs: _inAttacks,
    ...rest
  } = teamOpt
  // (the Favonius CRIT chances follow the builds, saved again once a result's gear is equipped:
  // the builds' changes are told apart, so equipping the result never outdates it; so do a
  // member's Shimenawa triggers, the rotation's for whatever it wears, and their timed events)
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
    const { timeline } = energyCalculator
    if (timeline)
      energyCalculator.timeline = {
        ...timeline,
        ...(timeline.rotation && {
          rotation: withoutDrains(timeline.rotation),
        }),
        ...(timeline.opening && { opening: withoutDrains(timeline.opening) }),
      }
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
 * switches (none for what its rotation times). A change since a run is what Recalculate updates its
 * damage for. `everySwitch`: as results kept it before the rotation kept the buffs it times.
 */
export function damageInputsKey(
  database: ArtCharDatabase,
  teamId: string,
  everySwitch = false
) {
  const team = database.teams.get(teamId)
  const teamOpt = everySwitch ? undefined : team?.teamOpt
  return sortedJson({
    members: (team?.loadoutData ?? []).map((datum) => {
      const member = database.teamChars.get(datum?.teamCharId)
      if (!member) return null
      const build =
        datum?.buildType === 'tc'
          ? database.buildTcs.get(datum.buildTcId)
          : undefined
      const char = build?.character ?? database.chars.get(member.key)
      const { conditional, bonusStats, infusionAura, hitMode, reaction } =
        member
      return {
        char: char && {
          level: char.level,
          ascension: char.ascension,
          constellation: char.constellation,
          talent: char.talent,
        },
        conditional:
          conditional && countedSwitches(teamOpt, member.key, conditional),
        bonusStats,
        infusionAura,
        hitMode,
        reaction,
      }
    }),
    conditional:
      team?.conditional && countedSwitches(teamOpt, 'team', team.conditional),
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
 * Its builds' main stats are always at +20: Team optimize's switch for the inventory's is not its.
 */
export function kqmRotationView(stored: TeamOpt): TeamOpt {
  const teamOpt = atOwnLevels(stored)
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
  return kqmRotationView(stored ?? initTeamOpt())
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
    // (Team optimize's own; KQM's switches hold what its rotation times)
    if (teamOpt.rotationBuffs) result.rotationBuffs = teamOpt.rotationBuffs
    else delete result.rotationBuffs
    return result
  }

/**
 * KQM's own switches for `buffs` off (in place): attacks that list those buffs wherever they are on
 * (`TeamOpt.rotationBuffs`) were copied to its rotation
 */
export function clearKqmSwitches(
  kqm: TeamOptKqm | undefined,
  buffs: readonly TeamOptBuffRef[] | undefined
) {
  for (const { owner, path } of buffs ?? []) {
    const switches = (
      owner === 'team' ? kqm?.teamConditional : kqm?.passives?.[owner]
    ) as Record<string, Record<string, string>> | undefined
    delete switches?.[path[0]]?.[path[1]]
  }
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
