import { deepClone, layeredAssignment } from '@genshin-optimizer/common/util'
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  enemyFreezeImmune,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  backgroundTeamReplay,
  kqmLockedWeapons,
  kqmMemberConstellation,
  kqmSimGear,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptRunRotation } from '@genshin-optimizer/engine/optimizers/team'
import {
  previewMeasurement,
  previewRotation,
  teamEnergyOf,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  firstRotations,
  HEXEREI_CHARACTERS,
  rotationAttacks,
  rotationBuffDefaults,
} from '@genshin-optimizer/engine/sim'
import type {
  SimTeam,
  TeamOptMember,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import {
  KQM_REPEATS,
  kqmBurstEvery,
  measuredEnergy,
  parseFrameData,
  parseTiming,
  perRotation,
  playedRotation,
  simTeamOf,
  simulateWritten,
  simulateWrittenAsync,
  teamBurstEvery,
  teamOptMembers,
  withOwnStates,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { Team, TeamOpt, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { i18n } from 'i18next'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { memberNamesOf } from './memberNames'
import type { Database, WriterUndo } from './rotationStore'
import {
  attacksPrint,
  cadenceKey,
  changedMembers,
  consKey,
  draftKey,
  editedByHand,
  enemyKey,
  frameDataKey,
  kqmRotationId,
  manualAttacksKey,
  membersKey,
  membersPrint,
  openerDraftKey,
  openerKey,
  playedKey,
  readStored,
  rotationIdOf,
  scopeAttacks,
  storageKey,
  timedGearPrintPrefix,
  timingKey,
  untimedRotation,
  writeStored,
  writtenRotationOf,
} from './rotationStore'
import { loggedFailure } from './runFailure'
import type { TeamOptUpdate } from './useTeamOpt'
import { kqmRotationUpdate } from './useTeamOpt'
import { yieldToPage } from './yieldToPage'

/**
 * The tab's ER calculator "Burst: Every 2nd / 3rd" (Team optimize's or KQM's), played as its runs
 * play it: those members' Bursts in one of every N rotations
 */
export function tabBurstEvery(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  const teamOpt = database.teams.get(teamId)?.teamOpt
  return kqm ? kqmBurstEvery(teamOpt?.kqm) : teamBurstEvery(teamOpt)
}
export const cadencePrint = (
  every: Partial<Record<CharacterKey, number>> | undefined
) =>
  JSON.stringify(
    Object.entries(every ?? {}).sort(([a], [b]) => a.localeCompare(b))
  )
const NO_CADENCE = cadencePrint(undefined)

/**
 * Whether a tab's saved attacks are to be played again with the Burst cadence its runs play
 * (Automatic ER measures it from the rotation once it is used): "record" for a rotation played
 * before the cadence was saved, with none to play
 */
export function cadenceReplay(
  database: Database,
  teamId: string,
  kqm?: boolean
): 'replay' | 'record' | undefined {
  const rid = rotationIdOf(teamId, kqm)
  if (!readStored(database, storageKey(rid))?.trim()) return undefined
  const cadence = cadencePrint(tabBurstEvery(database, teamId, kqm))
  const played = readStored(database, cadenceKey(rid))
  if (played === cadence) return undefined
  if (played === null && cadence === NO_CADENCE) return 'record'
  if (
    readStored(database, manualAttacksKey(rid)) === '1' ||
    editedByHand(database, teamId, kqm)
  )
    return undefined
  return 'replay'
}

/** A tab's enemy: the team's, or on the KQM tab its own (else the team's) */
const tabEnemyOf = (team: Team | undefined, kqm?: boolean) =>
  kqm ? (team?.teamOpt?.kqm?.enemy ?? team) : team

/** A fight that starts with no Energy, in a print */
const EMPTY_START = 'burstless'
/** …as printed while rotations counted from the start still had their first one's Bursts */
const EMPTY_START_BEFORE = 'empty'

/**
 * What a tab's enemy does to its reactions, as a rotation was played on it: whether it can be
 * frozen, its innate aura, and members' HP at the start (only when set, so older prints still match)
 */
export function enemyPrint(team: Team | undefined, kqm?: boolean) {
  const enemy = tabEnemyOf(team, kqm)
  const startHp = enemy?.fightSettings?.startHp
  const empty = startsWithoutEnergy(enemy)
  return JSON.stringify([
    enemyFreezeImmune(enemy),
    enemy?.innateAura ?? null,
    ...(startHp ? [startHp] : []),
    ...(empty ? [EMPTY_START] : []),
  ])
}

/**
 * Whether a tab's saved attacks are to be played again on its enemy as it is now (its freezing or
 * innate aura changed since, or its first rotation from no Energy was played with Bursts): "record"
 * for a rotation played before the enemy was saved with it, on an enemy without an innate aura (as
 * every enemy was then)
 */
export function enemyReplay(
  database: Database,
  teamId: string,
  kqm?: boolean
): 'replay' | 'record' | undefined {
  const rid = rotationIdOf(teamId, kqm)
  if (!readStored(database, storageKey(rid))?.trim()) return undefined
  const team = database.teams.get(teamId)
  const enemy = tabEnemyOf(team, kqm)
  const played = readStored(database, enemyKey(rid))
  const print = enemyPrint(team, kqm)
  if (played === print) return undefined
  const hadFirstBursts =
    startsWithoutEnergy(enemy) &&
    firstRotations(parseTiming(readStored(database, timingKey(rid)))) !==
      undefined
  if (!hadFirstBursts) {
    if (played === null && !enemy?.innateAura) return 'record'
    if (played === print.replace(EMPTY_START, EMPTY_START_BEFORE))
      return undefined
  }
  if (
    readStored(database, manualAttacksKey(rid)) === '1' ||
    editedByHand(database, teamId, kqm)
  )
    return undefined
  return 'replay'
}

type SavedRotationSettings = {
  kqm?: boolean
  i18n: i18n
  gender: GenderKey
}

/**
 * A tab's saved rotation played and used as "Use this rotation" does, for a team set up outside
 * its page (a KQM version): false when none is written, or it does not play
 */
export function applySavedRotation(
  database: Database,
  teamId: string,
  settings: SavedRotationSettings
): boolean {
  const playback = savedRotationPlayback(database, teamId, settings)
  if (!playback) return false
  let result: WrittenRotation | undefined
  try {
    result = simulateWritten(playback.options)
  } catch (error) {
    loggedFailure(error)
    return false
  }
  return playback.apply(result)
}

/**
 * `applySavedRotation`, yielding between sampled timelines; not used when what it plays changed
 * meanwhile (the rotation, its timing, the members or their constellations)
 */
export async function applySavedRotationAsync(
  database: Database,
  teamId: string,
  settings: SavedRotationSettings,
  cancelled: () => boolean = () => false
): Promise<boolean> {
  const use = await playRotation(
    settings.kqm,
    () => savedRotationPlayback(database, teamId, settings),
    cancelled
  )
  return !!use?.()
}

/**
 * A rotation played as a tab's saved one (`applySavedRotationAsync`), with nothing saved yet: what
 * uses it, once its text, settings and Burst cadence are the tab's. Undefined: it does not play
 */
export async function playGivenRotation(
  database: Database,
  teamId: string,
  settings: SavedRotationSettings,
  given: GivenRotation
): Promise<(() => boolean) | undefined> {
  // (the page draws between the press, the play and the save: one after the other they would hold it)
  await yieldToPage()
  return playRotation(
    settings.kqm,
    () => rotationPlayback(database, teamId, settings, given),
    undefined,
    yieldToPage
  )
}

async function playRotation(
  kqm: boolean | undefined,
  playbackNow: () => ReturnType<typeof rotationPlayback>,
  cancelled: () => boolean = () => false,
  /** Before what was played is used */
  pause?: () => Promise<void>
): Promise<(() => boolean) | undefined> {
  const playback = playbackNow()
  if (!playback) return undefined
  let result: WrittenRotation | undefined
  try {
    result = kqm
      ? (await previewRotation(playback.options, cancelled))?.result
      : await simulateWrittenAsync(playback.options, cancelled)
  } catch (error) {
    loggedFailure(error)
    return undefined
  }
  await pause?.()
  if (!result?.sim || cancelled() || playbackNow()?.inputs !== playback.inputs)
    return undefined
  return () => playback.apply(result)
}

/**
 * Whether a team's saved rotation is an older import never played here: its writer plays it
 * once, if its attacks were never edited
 */
export function unplayedImport(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  if (kqm || !database.teams.get(teamId)?.importedFrom) return false
  const rid = rotationIdOf(teamId, kqm)
  const played = readStored(database, playedKey(rid))
  return (
    !!played &&
    !played.startsWith(timedGearPrintPrefix) &&
    readStored(database, manualAttacksKey(rid)) !== '1' &&
    !editedByHand(database, teamId)
  )
}

/**
 * Team optimize's saved attacks brought up to date as its writer does on opening: played again
 * when the members' gear or constellations, the Burst cadence or the enemy changed since they were
 * played, or a rotation was played before it kept what it is read with now (`unplayedImport`,
 * `untimedRotation`); else the prints are kept. For a page that reads them without opening the
 * writer (the team's, its members'). True when they were played again.
 */
export async function refreshSavedRotation(
  database: Database,
  teamId: string,
  settings: { i18n: i18n; gender: GenderKey }
): Promise<boolean> {
  const rid = rotationIdOf(teamId)
  const cadence = cadenceReplay(database, teamId)
  if (cadence === 'record')
    writeStored(
      database,
      cadenceKey(rid),
      cadencePrint(tabBurstEvery(database, teamId))
    )
  const enemy = enemyReplay(database, teamId)
  if (enemy === 'record')
    writeStored(database, enemyKey(rid), enemyPrint(database.teams.get(teamId)))
  const changed = changedMembers(database, teamId)
  if (
    cadence !== 'replay' &&
    enemy !== 'replay' &&
    !changed &&
    !unplayedImport(database, teamId) &&
    !untimedRotation(database, teamId)
  )
    return false
  const members = membersPrint(database, teamId)
  const played = await applySavedRotationAsync(database, teamId, settings)
  // (one that can't be played keeps its attacks: not tried again before something else changes)
  if (!played && changed && members === membersPrint(database, teamId))
    writeStored(database, membersKey(rid), members)
  return played
}

/** A rotation to play for a tab, its settings as saved, and how often each Burst is used in it */
interface GivenRotation {
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
  burstEvery: Partial<Record<CharacterKey, number>> | undefined
}

function savedRotationPlayback(
  database: Database,
  teamId: string,
  settings: SavedRotationSettings
) {
  const rid = rotationIdOf(teamId, settings.kqm)
  if (readStored(database, manualAttacksKey(rid)) === '1') return undefined
  const { text, opener, timing } = writtenRotationOf(database, rid)
  return rotationPlayback(database, teamId, settings, {
    text,
    opener,
    timing: parseTiming(timing),
    frameData: parseFrameData(readStored(database, frameDataKey)),
    burstEvery: tabBurstEvery(database, teamId, settings.kqm),
  })
}

function rotationPlayback(
  database: Database,
  teamId: string,
  { kqm, i18n, gender }: SavedRotationSettings,
  { text, opener, timing, frameData, burstEvery }: GivenRotation
) {
  if (!text.trim()) return undefined
  const members = teamOptMembers(database, teamId)
  const team = simTeamFor(
    members,
    database,
    kqm
      ? (database.teams.get(teamId)?.teamOpt?.kqm ?? defaultTeamOptKqm)
      : undefined
  )
  return {
    inputs: JSON.stringify([
      text,
      opener,
      timing,
      frameData,
      team,
      members.map((m) => m.characterKey),
      burstEvery,
      enemyPrint(database.teams.get(teamId), kqm),
    ]),
    options: {
      kqm,
      text,
      opener,
      timing,
      frameData,
      team,
      names: memberNamesOf(members, i18n, gender),
      members,
      database,
      teamId,
      gender,
      openerWarning: (warning: string) => warning,
      burstEvery,
      // KQM builds its attack list once in applyWritten, against its saved buff defaults.
      timelineOnly: kqm,
    },
    apply(result: WrittenRotation | undefined) {
      if (!result?.sim) return false
      const setStored = (update: TeamOptUpdate) =>
        database.teams.initializeSettings(teamId, (t) => {
          const draft = structuredClone(t.teamOpt ?? initTeamOpt())
          t.teamOpt = update(draft) ?? draft
        })
      applyWritten({
        database,
        teamId,
        members,
        setTeamOpt: kqm
          ? (update) => setStored(kqmRotationUpdate(update))
          : setStored,
        result,
        text,
        opener,
        timing,
        frameData,
        kqm,
        constellations: team.constellations,
        preserveDraft: true,
        recordUndo: false,
      })
      return true
    },
  }
}

/** The members' names as the parser matches them (any language) */
export function useMemberNames(members: readonly TeamOptMember[]) {
  const { i18n } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const rosterKey = members.map((m) => m.characterKey).join(',')
  return useMemo(
    () =>
      memberNamesOf(
        rosterKey
          ? (rosterKey.split(',') as CharacterKey[]).map((characterKey) => ({
              characterKey,
            }))
          : [],
        i18n,
        gender
      ),
    [rosterKey, gender, i18n]
  )
}

/** The team as the simulation sees it (constellations, elements, the members' sets) */
export function useSimTeam(
  members: TeamOptMember[],
  /**
   * KQM theorycrafting's settings: its constellations and weapon locks before it has builds.
   */
  kqm?: TeamOptKqm,
  /**
   * With KQM: the builds of its result shown on the page, whose weapons and sets the rotation is
   * played with (their effects: Instructor, Noblesse Oblige...); none without a current result
   */
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
) {
  const database = useDatabase()
  const prev = useRef<{ sig: string; value: SimTeam }>()
  return useMemo(() => {
    const next = simTeamFor(members, database, kqm, kqmBuilds)
    const sig = JSON.stringify(next)
    if (prev.current?.sig === sig) return prev.current.value
    prev.current = { sig, value: next }
    return next
  }, [members, database, kqm, kqmBuilds])
}

/** `useSimTeam` outside a page */
export function simTeamFor(
  members: TeamOptMember[],
  database: Database,
  kqm?: TeamOptKqm,
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
): SimTeam {
  const own = simTeamOf(members, database)
  if (!kqm) return own
  return {
    ...own,
    constellations: Object.fromEntries(
      own.members.map((k) => [k, kqmMemberConstellation(k, kqm)])
    ),
    gear: Object.fromEntries(
      own.members.flatMap((k) => {
        const build = kqmBuilds?.[k]
        if (build) return [[k, kqmSimGear(build)]]
        // (a member locked to one weapon plays with it; to several, the search has yet to pick)
        const locked = kqmLockedWeapons(k, kqm)
        return locked?.length === 1
          ? [[k, { weapon: locked[0].key, refinement: locked[0].refinement }]]
          : []
      })
    ),
  }
}

/**
 * KQM theorycrafting's own play of the written rotation (`KqmRunArgs.replay`, see
 * `writtenKqmReplay`), with the KQM tab's saved opener, timing and frame data. Nothing written:
 * undefined (the attacks entered are used as they are).
 */
export function kqmRotationReplay(args: KqmRotationReplayArgs) {
  return writtenKqmReplay(kqmRotationReplayOptions(args))
}

type KqmRotationReplayArgs = {
  database: Database
  teamId: string
  members: TeamOptMember[]
  gender: GenderKey
  names: RotationMember[]
  teamOpt: TeamOpt
  /** Another rotation to play (one constellation's own); absent: the team's written one */
  text?: string
  /** juanlab: another opener to play before it; absent: the team's written one */
  opener?: string
  /** juanlab: other timing settings (frame edits, swap time); absent: the team's own */
  timing?: RotationTimingSettings
  /** Where each play adds its parser's and simulation's warnings */
  warnings?: string[]
}

export function kqmRotationReplayOptions({
  database,
  teamId,
  members,
  gender,
  names,
  teamOpt,
  text: given,
  opener: givenOpener,
  timing: givenTiming,
  warnings,
}: KqmRotationReplayArgs) {
  const kqmId = kqmRotationId(teamId)
  // (attacks changed by hand since the rotation was played: a run takes them as they are;
  // juanlab: another rotation given is played as given, none of the team's is read)
  const useAttacks =
    given === undefined &&
    (readStored(database, manualAttacksKey(kqmId)) === '1' ||
      editedByHand(database, teamId, true))
  const text =
    given ?? (useAttacks ? '' : (readStored(database, storageKey(kqmId)) ?? ''))
  return {
    database,
    teamId,
    members,
    gender,
    names,
    teamOpt,
    text,
    opener:
      givenOpener ??
      (useAttacks ? '' : (readStored(database, openerKey(kqmId)) ?? '')),
    timing:
      givenTiming ??
      parseTiming(useAttacks ? null : readStored(database, timingKey(kqmId))),
    frameData: parseFrameData(readStored(database, frameDataKey)),
    warnings,
  }
}

type TeamRotationEnergyArgs = {
  database: Database
  teamId: string
  members: TeamOptMember[]
  gender: GenderKey
  names: RotationMember[]
  team: SimTeam
  /** Another rotation to play, with the saved opener and timing; absent: the written one */
  text?: string
  /**
   * The Burst cadence to play (a Burst scenario's); absent: the one the rotation measures when
   * played with it (`measuredEnergy`), as Automatic ER counts it
   */
  burstEvery?: Partial<Record<CharacterKey, number>>
  /** Members whose Burst cadence is set by hand (their Burst chips): played so, the rest measured */
  fixed?: Partial<Record<CharacterKey, number>>
  /** Saved rotation settings when already loaded (defaults to reading from storage) */
  saved?: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
}

/**
 * Team optimize's written rotation played with the members' own constellations and gear, as KQM's
 * replay plays its own: the ER calculator's inputs as it plays them, and its length (s). Nothing
 * written: undefined.
 */
export function teamRotationEnergy(
  args: TeamRotationEnergyArgs
): { energy: RotationEnergy; rotationTime: number } | undefined {
  const at = (
    burstEvery: Partial<Record<CharacterKey, number>> | undefined
  ) => {
    const playArgs = teamEnergyPlay(args, burstEvery)
    return playArgs && teamEnergyOf(playArgs, simulateWritten(playArgs))
  }
  return args.burstEvery
    ? at(args.burstEvery)
    : measuredEnergy(
        args.members.map((m) => m.characterKey),
        at,
        args.fixed
      )
}

/**
 * `teamRotationEnergy`, including the sampled timelines and cadence search, in the preview worker;
 * with the rotation's length with Sacrificial Skill resets when they change it
 */
export async function teamRotationEnergyAsync(
  args: TeamRotationEnergyArgs,
  isCancelled: () => boolean
): Promise<
  | {
      energy: RotationEnergy
      rotationTime: number
      sacrificialRotationTime?: number
    }
  | undefined
> {
  const playArgs = teamEnergyPlay(args, args.burstEvery)
  return playArgs && previewMeasurement(playArgs, args.fixed, isCancelled)
}

function teamEnergyPlay(
  {
    database,
    teamId,
    members,
    gender,
    names,
    team,
    text: given,
    saved,
  }: TeamRotationEnergyArgs,
  burstEvery: Partial<Record<CharacterKey, number>> | undefined
) {
  if (
    given === undefined &&
    readStored(database, manualAttacksKey(teamId)) === '1'
  )
    return undefined
  const text = given ?? readStored(database, storageKey(teamId)) ?? ''
  if (!text.trim()) return undefined
  return {
    text,
    opener: saved?.opener ?? readStored(database, openerKey(teamId)) ?? '',
    timing:
      saved?.timing ?? parseTiming(readStored(database, timingKey(teamId))),
    frameData:
      saved?.frameData ?? parseFrameData(readStored(database, frameDataKey)),
    names,
    members,
    database,
    teamId,
    gender,
    openerWarning: (w: string) => w,
    team,
    repeats: KQM_REPEATS,
    keep: 'last2' as const,
    samples: 32,
    burstEvery,
    sacrificial: false,
  }
}

/** The saved rotation to replay for a gear search, with localized member aliases. */
export function teamRunRotation(
  database: Database,
  gender: GenderKey,
  i18n: i18n,
  teamId: string
): TeamOptRunRotation | undefined {
  if (readStored(database, manualAttacksKey(teamId)) === '1') return undefined
  const { text, opener, timing } = writtenRotationOf(database, teamId)
  if (!text.trim()) return undefined
  return {
    text,
    opener,
    timing: parseTiming(timing),
    frameData: parseFrameData(readStored(database, frameDataKey)),
    names: memberNamesOf(teamOptMembers(database, teamId), i18n, gender),
  }
}

/**
 * `teamRunRotation` for a Team optimize run and its recalculation: none when the attacks were
 * changed by hand since the rotation was played (the run takes them as they are). Timed set
 * previews and explicit investment rotation variants can still use the written rotation.
 */
export function teamRunRotationForRun(
  database: Database,
  gender: GenderKey,
  i18n: i18n,
  teamId: string
): TeamOptRunRotation | undefined {
  if (editedByHand(database, teamId)) return undefined
  return teamRunRotation(database, gender, i18n, teamId)
}

/** KQM tab's saved rotation metadata (for running replays inside parallel worker threads). */
export function kqmRunRotation(
  database: Database,
  gender: GenderKey,
  i18n: i18n,
  teamId: string
): TeamOptRunRotation {
  const kqmId = kqmRotationId(teamId)
  const useAttacks = readStored(database, manualAttacksKey(kqmId)) === '1'
  return {
    text: useAttacks ? '' : (readStored(database, storageKey(kqmId)) ?? ''),
    opener: useAttacks ? '' : (readStored(database, openerKey(kqmId)) ?? ''),
    timing: parseTiming(
      useAttacks ? null : readStored(database, timingKey(kqmId))
    ),
    frameData: parseFrameData(readStored(database, frameDataKey)),
    names: memberNamesOf(teamOptMembers(database, teamId), i18n, gender),
  }
}

const timedSetEffects = new Map<
  string,
  Partial<Record<CharacterKey, ReadonlySet<string>>> | undefined
>()

/**
 * A saved rotation's key (its team and attacks): saved settings come back as new objects, a
 * weapon ticked in Weapons too, so the attacks' content stands for them (worked out once each)
 */
const timedKeys = new WeakMap<object, string>()

function timedKey(teamId: string, teamOpt: TeamOpt) {
  let key = timedKeys.get(teamOpt.attacks)
  if (key === undefined) {
    key = `${teamId}|${JSON.stringify(teamOpt.attacks)}`
    timedKeys.set(teamOpt.attacks, key)
  }
  return key
}

function keepTimed(
  key: string,
  timed: Partial<Record<CharacterKey, Set<string>>> | undefined
) {
  timedSetEffects.set(key, timed)
  // (a few rotations kept: the ones a session goes back and forth between)
  if (timedSetEffects.size > 8)
    timedSetEffects.delete(timedSetEffects.keys().next().value!)
  return timed
}

type TimedSets = Partial<Record<CharacterKey, ReadonlySet<string>>>
/** The plays under way, per saved rotation (`timedKey`): whoever asks next waits for the same */
const timedJobs = new Map<string, Promise<TimedSets | undefined>>()

/**
 * The set effects (`set.condition`) the written rotation turns on and off for each member, for any
 * set it may wear: in a Team optimize run they follow the rotation, not the member's switches.
 * Undefined without a written rotation. Kept per saved rotation (`timedKey`); played in a
 * background worker (a team's play with every set as a candidate can take seconds), once however
 * many ask.
 */
export function teamTimedSetEffects(
  database: Database,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt
): Promise<TimedSets | undefined> {
  const key = timedKey(teamId, teamOpt)
  if (timedSetEffects.has(key)) return Promise.resolve(timedSetEffects.get(key))
  const running = timedJobs.get(key)
  if (running) return running
  const job = playTimedSetEffects(database, gender, i18n, teamId, teamOpt)
    .catch(() => undefined)
    .then((attacks) => keepTimed(key, attacks && timedRefs(attacks)))
    .finally(() => timedJobs.delete(key))
  timedJobs.set(key, job)
  return job
}

async function playTimedSetEffects(
  database: Database,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt
) {
  const rotation = teamRunRotation(database, gender, i18n, teamId)
  if (!rotation) return undefined
  const members = teamOptMembers(database, teamId)
  const { replay, close } = backgroundTeamReplay({
    database,
    teamId,
    members,
    gender,
    teamOpt,
    ...rotation,
    includeEnergy: false,
  })
  try {
    const own = simTeamOf(members, database).gear
    const played = await replay?.({
      gear: Object.fromEntries(
        Object.entries(own).map(([k, gear]) => [
          k,
          { ...gear, candidates: { sets: allArtifactSetKeys, weapons: [] } },
        ])
      ),
      overrides: {},
    })
    return played?.attacks
  } finally {
    close()
  }
}

/**
 * `teamTimedSetEffects`, worked out after the page paints (for the Optimize gear dialog, while
 * `isWanted`); undefined until then
 */
export function useTimedSetEffects(
  teamId: string,
  teamOpt: TeamOpt,
  isWanted: boolean
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [timed, setTimed] = useState<TimedSets | undefined>(() =>
    timedSetEffects.get(timedKey(teamId, teamOpt))
  )
  useEffect(() => {
    if (!isWanted) return undefined
    let cancelled = false
    const id = setTimeout(() => {
      void teamTimedSetEffects(database, gender, i18n, teamId, teamOpt).then(
        (next) => {
          if (!cancelled) setTimed(next)
        }
      )
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [database, gender, i18n, teamId, teamOpt, isWanted])
  return timed
}

/** Works `useTimedSetEffects` out ahead, once the page is idle: the dialog then opens on it */
export function useTimedSetsAhead(
  teamId: string,
  teamOpt: TeamOpt,
  isWanted: boolean
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  useEffect(() => {
    if (!isWanted) return undefined
    const start = () =>
      void teamTimedSetEffects(database, gender, i18n, teamId, teamOpt)
    if (typeof requestIdleCallback !== 'function') {
      const id = setTimeout(start, 3000)
      return () => clearTimeout(id)
    }
    const id = requestIdleCallback(start, { timeout: 8000 })
    return () => cancelIdleCallback(id)
  }, [database, gender, i18n, teamId, teamOpt, isWanted])
}

/** Each member's set conditions the attacks decide (states and limits) */
function timedRefs(attacks: TeamOpt['attacks']) {
  const sets = new Set<string>(allArtifactSetKeys)
  const out: Partial<Record<CharacterKey, Set<string>>> = {}
  const add = (
    refs?: readonly { owner: string; path: readonly string[] }[]
  ) => {
    for (const { owner, path } of refs ?? [])
      if (owner !== 'team' && sets.has(path[0] ?? ''))
        (out[owner as CharacterKey] ??= new Set()).add(path.join('.'))
  }
  for (const list of Object.values(attacks))
    for (const a of list ?? []) {
      add(a.states)
      add(a.limits)
      for (const snap of a.statSnapshots ?? []) add(snap.states)
      for (const states of Object.values(a.reactionContributorStates ?? {}))
        add(states)
    }
  return out
}

/** Every member's hits in a played rotation */
export const writtenHits = (result: WrittenRotation) =>
  Object.values(result.attacks ?? {}).reduce(
    (n, attacks) => n + (attacks ?? []).reduce((m, a) => m + (a.hits ?? 1), 0),
    0
  )

/** A rotation's length as the team keeps it (s, to 0.1) */
const savedSeconds = (frames: number, rotations: number) =>
  Math.round((frames / 60 / rotations) * 10) / 10

/**
 * The members' attacks once a play's are used: its own, and for a member the simulation can't play
 * those entered by hand (`kept`), with the switches they counted (`timed`: what the play times)
 */
const attacksLeft = (
  { counted, sim, own }: WrittenRotation,
  keys: readonly CharacterKey[],
  attacks: TeamOpt['attacks'],
  kept: TeamOpt['attacks'],
  timed: TeamOpt['rotationBuffs']
): TeamOpt['attacks'] =>
  Object.fromEntries(
    keys.flatMap((k) => {
      if (!(counted?.sim ?? sim)?.unsupported.includes(k))
        return [[k, attacks[k] ?? []]]
      if (!timed || !own || !kept[k]) return []
      return [
        [
          k,
          kept[k].map((attack) =>
            withOwnStates(attack, timed, ({ owner, path }) =>
              own(owner, [...path])
            )
          ),
        ],
      ]
    })
  )

/** The attacks and length (s) Team optimize has once a written rotation is used (`applyWritten`) */
export function usedRotation(
  result: WrittenRotation,
  keys: readonly CharacterKey[],
  kept: TeamOpt['attacks']
) {
  const sim = result.counted?.sim ?? result.sim
  const played = playedRotation(result, keys)
  if (!sim || !played) return undefined
  return {
    attacks: {
      ...kept,
      ...attacksLeft(result, keys, played.attacks, kept, played.rotationBuffs),
    },
    seconds: savedSeconds(sim.frames, result.counted?.rotations ?? 1),
  }
}

/**
 * Uses a played rotation: every member's attacks (with the buffs it times) and the rotation time,
 * the writer's settings saved. Gives back what it replaced, for Undo.
 */
export function applyWritten({
  database,
  teamId,
  members,
  setTeamOpt,
  result,
  text,
  opener,
  timing,
  frameData,
  kqm,
  constellations,
  playedCadence,
  preserveDraft = false,
  recordUndo = true,
}: {
  database: Database
  teamId: string
  members: TeamOptMember[]
  setTeamOpt: (update: TeamOptUpdate) => void
  result: WrittenRotation
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
  /**
   * The KQM tab's rotation (its saved text; `setTeamOpt` is then the tab's, changing its own
   * attacks), not Team optimize's
   */
  kqm?: boolean
  /** The constellations it was played at (a change plays it again: `useRotationWriter`) */
  constellations: Partial<Record<CharacterKey, number>>
  /** A preview may already have measured its own frequency while the tab still has the old one. */
  playedCadence?: Partial<Record<CharacterKey, number>>
  /** Replaying the saved rotation updates its attacks without submitting the writer's edits. */
  preserveDraft?: boolean
  /** Saved replays have no undo UI. */
  recordUndo?: boolean
}): WriterUndo | undefined {
  const rid = rotationIdOf(teamId, kqm)
  const attacksNow = () => scopeAttacks(database, teamId, kqm)
  const { own } = result
  // (the rotations counted: their buffs, attacks and time, per rotation)
  const sim = result.counted?.sim ?? result.sim
  const rotations = result.counted?.rotations ?? 1
  if (!sim || !own) return undefined
  const keys = members.map((m) => m.characterKey)
  const before = database.teams.get(teamId)
  const snapshot = recordUndo
    ? {
        // Cached teams are deeply frozen. Undo can retain the previous attack list by reference.
        teamOpt: before?.teamOpt,
        teamConditional: structuredClone(before?.conditional ?? {}),
        charConditionals: Object.fromEntries(
          members.map((m) => [
            m.teamCharId,
            structuredClone(
              database.teamChars.get(m.teamCharId)?.conditional ?? {}
            ),
          ])
        ),
        storage: Object.fromEntries(
          [
            storageKey(rid),
            manualAttacksKey(rid),
            draftKey(rid),
            openerDraftKey(rid),
            openerKey(rid),
            timingKey(rid),
            consKey(rid),
            membersKey(rid),
            cadenceKey(rid),
            enemyKey(rid),
            playedKey(rid),
            frameDataKey,
          ].map((k) => [k, readStored(database, k)])
        ),
        replaced: Object.values(attacksNow()).some((a) => !!a?.length),
        handEdits: editedByHand(database, teamId, kqm),
      }
    : undefined
  // The KQM tab's own switches take the buffs the rotation times (at the state they are in for
  // most hits), so it lists them on; the attacks outside them turn them off. Team optimize leaves
  // the team's and members' switches as they are: its attacks carry what the rotation times, and
  // its buff list shows them as from the rotation.
  const defaults = kqm
    ? rotationBuffDefaults(sim).filter(
        (d) => d.owner === 'team' || keys.includes(d.owner)
      )
    : []
  if (kqm)
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      const teamSwitches = structuredClone(
        settings.teamConditional ?? { resonance: {}, reaction: {} }
      )
      const passives = structuredClone(settings.passives ?? {})
      for (const d of defaults)
        if (d.owner === 'team') layeredAssignment(teamSwitches, d.path, d.value)
        else layeredAssignment((passives[d.owner] ??= {}), d.path, d.value)
      settings.teamConditional = teamSwitches
      settings.passives = passives
    })
  // Hexerei: Witch's Homework is taken as done for each Hexerei member (gcsim's default), so its
  // bonuses apply even alone; their Secret Rite effects still need two (the sheets' tally)
  // (KQM's rules count it already)
  const hexerei = members.filter(
    (m) => !kqm && HEXEREI_CHARACTERS.includes(m.characterKey)
  )
  for (const m of hexerei)
    database.teamChars.set(m.teamCharId, (teamChar) => {
      const values = deepClone(teamChar.conditional ?? {})
      layeredAssignment(values, [m.characterKey, 'lockHomework'], 'on')
      teamChar.conditional = values
    })
  // Team optimize's attacks list the buffs the rotation times wherever they are on: the members'
  // switches for them, now or changed later, don't count
  const played = kqm ? undefined : playedRotation(result, keys)
  const timed = played?.rotationBuffs
  const attacks =
    played?.attacks ??
    perRotation(
      rotationAttacks(sim, (owner, path) => {
        const d = defaults.find(
          (x) => x.owner === owner && x.path.join('.') === path.join('.')
        )
        return d ? d.value : own(owner, path)
      }),
      rotations
    )
  const seconds = savedSeconds(sim.frames, rotations)
  const kept = attacksNow()
  const update = (o: TeamOpt) => {
    Object.assign(o.attacks, attacksLeft(result, keys, attacks, kept, timed))
    if (timed) o.rotationBuffs = timed
    if (seconds) o.rotationTime = seconds
  }
  // (the setter is the tab's: on the KQM tab it changes KQM's rotation, `kqmRotationUpdate`)
  setTeamOpt(update)
  if (!preserveDraft) {
    writeStored(database, draftKey(rid), null)
    writeStored(database, openerDraftKey(rid), null)
  }
  const after = attacksNow()
  database.teams.setRotationFields(rid, {
    Text: text,
    UseAttacks: null,
    Opener: opener,
    Timing: JSON.stringify(timing),
    Cons: JSON.stringify(constellations),
    Members: kqm ? null : membersPrint(database, teamId, timing),
    Cadence: cadencePrint(
      playedCadence ?? tabBurstEvery(database, teamId, kqm)
    ),
    Enemy: enemyPrint(database.teams.get(teamId), kqm),
    Played: (kqm ? '' : timedGearPrintPrefix) + attacksPrint(after),
  })
  writeStored(database, frameDataKey, JSON.stringify(frameData))
  return (
    snapshot && {
      ...snapshot,
      kqm: !!kqm,
      after: JSON.stringify(after),
    }
  )
}
