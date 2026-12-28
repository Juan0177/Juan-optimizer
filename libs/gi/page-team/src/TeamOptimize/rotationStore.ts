import {
  type FrameData,
  PLAYER_SKILL_VERSION,
  type RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simTeamPrint,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  RotationDocumentField,
  Team,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useCallback, useMemo } from 'react'
import { useFollowed } from './useFollowed'
import { kqmRotationView, sortedJson } from './useTeamOpt'

export const storageKey = (teamId: string) => `teamOptRotationText_${teamId}`

export const manualAttacksKey = (teamId: string) =>
  `teamOptRotationUseAttacks_${teamId}`

/** What was typed but not used yet (kept when the writer closes) */
export const draftKey = (teamId: string) => `teamOptRotationDraft_${teamId}`

export const openerKey = (teamId: string) => `teamOptRotationOpener_${teamId}`

/** The opener typed but not used yet (kept when the writer closes, as the rotation's draft) */
export const openerDraftKey = (teamId: string) =>
  `teamOptRotationOpenerDraft_${teamId}`

/**
 * The KQM tab's rotation: its saved text, opener and timing under their own keys (the Team
 * optimize tab's are the team's id)
 */
export const kqmRotationId = (teamId: string) => `${teamId}_kqm`

/** The saved rotation's id for a tab: the team's (Team optimize), or `kqmRotationId` */
export const rotationIdOf = (teamId: string, kqm?: unknown) =>
  kqm ? kqmRotationId(teamId) : teamId

/** The KQM tab's rotation set up from Team optimize's the first time (a copy) */
export function copyRotationToKqm(
  database: Database,
  teamId: string,
  /** The members' own constellations (Team optimize's attacks were played at them) */
  own: Partial<Record<CharacterKey, number>>,
  replace = false
) {
  const kqmId = kqmRotationId(teamId)
  // (the copied attacks were played at the members' own constellations: at KQM's, the KQM tab
  // plays the rotation again and says what changed)
  if (replace) {
    writeStored(database, draftKey(kqmId), null)
    writeStored(database, openerDraftKey(kqmId), null)
    writeStored(database, consKey(kqmId), null)
    writeStored(database, copiedKey(kqmId), null)
  }
  if (readStored(database, storageKey(teamId))?.trim()) {
    writeStored(
      database,
      consKey(kqmId),
      readStored(database, consKey(teamId)) ?? JSON.stringify(own)
    )
    writeStored(database, copiedKey(kqmId), replace ? 'asked' : '1')
  }
  for (const key of [
    storageKey,
    openerKey,
    timingKey,
    manualAttacksKey,
    playedKey,
  ]) {
    const source = readStored(database, key(teamId))
    if (
      replace ||
      (readStored(database, key(kqmId)) === null && source !== null)
    )
      writeStored(database, key(kqmId), source)
  }
}

/**
 * Team optimize's rotation replaced by the KQM tab's: its text, opener and timing, and its attacks.
 * A written one is played again at the members' own constellations, which also turns on the buffs
 * it times for the team.
 */
export function copyRotationFromKqm(database: Database, teamId: string) {
  const kqmId = kqmRotationId(teamId)
  for (const key of [draftKey, openerDraftKey])
    writeStored(database, key(teamId), null)
  for (const key of [
    storageKey,
    openerKey,
    timingKey,
    manualAttacksKey,
    playedKey,
  ])
    writeStored(database, key(teamId), readStored(database, key(kqmId)))
  if (readStored(database, storageKey(kqmId))?.trim()) {
    // (no constellations recorded: the tab plays it again at its own)
    writeStored(database, consKey(teamId), '{}')
    writeStored(database, membersKey(teamId), null)
    writeStored(database, copiedKey(teamId), 'asked')
  }
  database.teams.set(teamId, (team) => {
    const kqm = team.teamOpt?.kqm
    if (!team.teamOpt || !kqm?.attacks) return
    const { rotationTime, onField } = kqm
    const {
      // (KQM's attacks go by KQM's switches: played again, they list the buffs they time)
      rotationBuffs: _buffs,
      rotationTime: _time,
      onField: _onField,
      ...kept
    } = team.teamOpt
    team.teamOpt = {
      ...kept,
      attacks: structuredClone(kqm.attacks),
      ...(rotationTime !== undefined && { rotationTime }),
      ...(onField !== undefined && { onField }),
    }
  })
}

/**
 * A written rotation as played, as what records it keeps it (KQM's ER targets): its text with its
 * opener, timing and frame data; empty when none is written
 */
export const playedRotationKey = (
  text: string,
  opener: string,
  timing: RotationTimingSettings,
  frameData: FrameData
) =>
  text.trim()
    ? `${text.trim()}|${JSON.stringify([opener, timing, frameData])}`
    : ''

/** A tab's saved timing settings (rotations counted, the opener's, swap edits) */
export function savedTimingOf(database: Database, rid: string) {
  return parseTiming(readStored(database, timingKey(rid)))
}

/** A timing with no settings, as a rotation played saves it */
export const NO_TIMING = JSON.stringify(parseTiming(null))

/** The rotation's timing as saved: none saved is `NO_TIMING` too */
export const savedTimingText = (database: Database, rid: string) =>
  readStored(database, timingKey(rid)) || NO_TIMING

/**
 * The rotation a tab's run plays (KQM's, or Team optimize's with `kqm` off), as
 * `savedPlayedRotationKey`: none when the tab's attacks were changed by hand since it was played
 * (the run takes them as they are)
 */
export function runPlayedRotationKey(
  database: Database,
  teamId: string,
  kqm = true
) {
  return editedByHand(database, teamId, kqm)
    ? ''
    : savedPlayedRotationKey(database, rotationIdOf(teamId, kqm))
}

/** `playedRotationKey` of a tab's saved rotation */
export function savedPlayedRotationKey(database: Database, rid: string) {
  const manual = readStored(database, manualAttacksKey(rid)) === '1'
  return playedRotationKey(
    manual ? '' : (readStored(database, storageKey(rid)) ?? ''),
    readStored(database, openerKey(rid)) ?? '',
    parseTiming(readStored(database, timingKey(rid))),
    parseFrameData(readStored(database, frameDataKey))
  )
}

/**
 * A tab's written rotation set from outside the writer (a KQM version's): its text and opener,
 * with what was typed, played or copied for the one before forgotten; its timing when given
 */
export function setWrittenRotation(
  database: Database,
  rid: string,
  { text, opener, timing }: { text: string; opener: string; timing?: string }
) {
  writeStored(database, draftKey(rid), null)
  writeStored(database, openerDraftKey(rid), null)
  database.teams.setRotationFields(rid, {
    UseAttacks: null,
    Played: null,
    Cons: null,
    Members: null,
    Copied: null,
    Text: text,
    Opener: opener || null,
    ...(timing !== undefined ? { Timing: timing || null } : {}),
  })
}

/** A tab's saved rotation settings as stored: its text, opener and timing (JSON) */
export function writtenRotationOf(database: Database, rid: string) {
  return {
    text: readStored(database, storageKey(rid)) ?? '',
    opener: readStored(database, openerKey(rid)) ?? '',
    timing: readStored(database, timingKey(rid)) ?? '',
  }
}

const teamOptOf = (team: Team | undefined) => team?.teamOpt

/** Both tabs hold the same rotation: the same written text, opener and timing, or the same attacks */
export function useSameRotations(teamId: string) {
  const kqmId = kqmRotationId(teamId)
  const own = useRotationDocument(teamId)
  const kqm = useRotationDocument(kqmId)
  const teamOpt = useTeam(teamId, teamOptOf)
  return useMemo(() => {
    if (own.text || kqm.text)
      return (
        own.text === kqm.text &&
        own.opener === kqm.opener &&
        own.timing === kqm.timing
      )
    return (
      JSON.stringify(teamOpt?.attacks ?? {}) ===
      JSON.stringify(teamOpt?.kqm?.attacks ?? {})
    )
  }, [own, kqm, teamOpt])
}

/** A tab's written rotation as saved: its text (none when attacks are entered by hand), opener, timing */
function useRotationDocument(rid: string) {
  const text = useStored(storageKey(rid))
  const manual = useStored(manualAttacksKey(rid)) === '1'
  const opener = useStored(openerKey(rid)) ?? ''
  const timing = useStored(timingKey(rid)) ?? ''
  return useMemo(
    () => ({ text: manual ? '' : (text ?? '').trim(), opener, timing }),
    [text, manual, opener, timing]
  )
}

/** The constellations the written rotation was last played at (its tab's: own, or KQM's) */
export const consKey = (teamId: string) => `teamOptRotationCons_${teamId}`

/**
 * The constellations a rotation was last played at, the same in whatever order the members stood
 * then (none: not kept; `{}`: to be played again at the members' own)
 */
export function playedConstellations(database: Database, rotationId: string) {
  const kept = readStored(database, consKey(rotationId))
  if (kept === null) return null
  try {
    return sortedJson(JSON.parse(kept))
  } catch {
    return '{}'
  }
}

/** What Team optimize's was last played with: constellations, weapons and set effects (`membersPrint`) */
export const membersKey = (teamId: string) => `teamOptRotationMembers_${teamId}`
/** The Burst cadence it was last played with (`tabBurstEvery`) */
export const cadenceKey = (teamId: string) => `teamOptRotationCadence_${teamId}`
/** The enemy it was last played on, as its reactions go (`enemyPrint`: freezing, its own element) */
export const enemyKey = (teamId: string) => `teamOptRotationEnemy_${teamId}`

/**
 * Set while a tab's rotation is a fresh copy of the other's: its first play says so, unless the
 * player asked for the copy (`asked`: said there, with an Undo)
 */
export const copiedKey = (teamId: string) => `teamOptRotationCopied_${teamId}`

export const timingKey = (teamId: string) => `teamOptRotationTiming_${teamId}`

/** A fingerprint of the attacks the written rotation was last played into (hand edits change them) */
export const playedKey = (teamId: string) => `teamOptRotationPlayed_${teamId}`

export const timedGearPrintPrefix = 'timed-gear:'

const prints = new WeakMap<object, string>()

export function attacksPrint(attacks: unknown) {
  // (saved attacks are replaced, not changed, when edited: one print per list)
  const cached =
    attacks && typeof attacks === 'object' ? prints.get(attacks) : undefined
  if (cached) return cached
  const text = JSON.stringify(attacks)
  let h = 2166136261
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  const print = `${text.length}:${h >>> 0}`
  if (attacks && typeof attacks === 'object') prints.set(attacks, print)
  return print
}

function matchesAttacksPrint(played: string, attacks: unknown) {
  const fingerprint = attacksPrint(attacks)
  return played === fingerprint || played === timedGearPrintPrefix + fingerprint
}

/** A tab's attacks were changed by hand since its written rotation was played into them */
export function editedByHand(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  const rid = rotationIdOf(teamId, kqm)
  if (!readStored(database, storageKey(rid))?.trim()) return false
  if (readStored(database, manualAttacksKey(rid)) === '1') return false
  const played = readStored(database, playedKey(rid))
  return (
    played !== null &&
    !matchesAttacksPrint(played, scopeAttacks(database, teamId, kqm))
  )
}

/**
 * Whether Team optimize's saved rotation was played before it kept the buffs it times
 * (`TeamOpt.rotationBuffs`), so it is played again once; not one whose attacks were edited
 */
export function untimedRotation(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  return (
    !kqm &&
    !database.teams.get(teamId)?.teamOpt?.rotationBuffs &&
    hasPlayedAttacks(database, teamId)
  )
}

/** Whether Team optimize's attacks are its written rotation's: none entered or changed by hand */
const hasPlayedAttacks = (database: Database, teamId: string) =>
  !!readStored(database, storageKey(teamId))?.trim() &&
  readStored(database, manualAttacksKey(teamId)) !== '1' &&
  !editedByHand(database, teamId)

/**
 * `simTeamPrint` of a team with its members' builds as they are now, and how a player's presses are
 * worked out where its rotation (`timing`) is played at Normal or Casual
 */
export const membersPrint = (
  database: Database,
  teamId: string,
  { playerSkill } = parseTiming(readStored(database, timingKey(teamId)))
) =>
  simTeamPrint(simTeamOf(teamOptMembers(database, teamId), database)) +
  (playerSkill ? ` ${playerSkill} ${PLAYER_SKILL_VERSION}` : '')

/**
 * Whether a member's constellation, weapon or set effects changed since Team optimize's saved
 * rotation was played (or how its player skill plays it): its attacks carry their effects, so it is
 * played again; not one whose attacks were edited
 */
export const changedMembers = (database: Database, teamId: string) =>
  readStored(database, membersKey(teamId)) !== membersPrint(database, teamId) &&
  hasPlayedAttacks(database, teamId)

/**
 * Before a hand edit of a tab's attacks: a rotation played before its attacks were recorded (no
 * print saved) takes the attacks as they are as played, so the edit counts as one
 */
export function noteHandEdit(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  const rid = rotationIdOf(teamId, kqm)
  if (!readStored(database, storageKey(rid))?.trim()) return
  if (readStored(database, manualAttacksKey(rid)) === '1') return
  if (readStored(database, playedKey(rid)) !== null) return
  writeStored(
    database,
    playedKey(rid),
    attacksPrint(scopeAttacks(database, teamId, kqm))
  )
}

/** Whether a tab's attacks were changed by hand since its written rotation was played */
export function useEditedByHand(teamId: string, kqm?: boolean) {
  const rid = rotationIdOf(teamId, kqm)
  const text = useStored(storageKey(rid))
  const manual = useStored(manualAttacksKey(rid)) === '1'
  const played = useStored(playedKey(rid))
  const teamOpt = useTeam(teamId, teamOptOf)
  const attacks = teamOpt && (kqm ? kqmRotationView(teamOpt) : teamOpt).attacks
  return useMemo(
    () =>
      !!text?.trim() &&
      !manual &&
      played !== null &&
      !matchesAttacksPrint(played, attacks ?? {}),
    [text, manual, played, attacks]
  )
}

/**
 * Character frame data: the player's own, for every team. (Ping, once its own setting that
 * delayed every action, is now the swap time it gives, in each team's timing.)
 */
export const frameDataKey = 'teamOpt.frameData'

/** A placeholder rotation with the team's own members: the supports, then the first member */
export const exampleRotation = (names: string[]) => {
  if (!names.length) return 'Zibai E N1 E N4 Q -> Zibai'
  const [main, ...supports] = names
  if (!supports.length) return `${main} E Q N2 CA N2 CA`
  return [
    ...supports.map((n) => `${n} E Q`),
    `${main} E N2 CA N2 CA`,
    supports[0],
  ].join(' -> ')
}

/** The writer's saved state, with a signal so every view of it (the inline field, the writer) follows */
const storageEvent = 'teamOpt.rotationStorage'

function rotationField(key: string) {
  const match =
    /^teamOptRotation(Text|Draft|Opener|OpenerDraft|Timing|Cons|Members|Cadence|Enemy|Copied|Played|UseAttacks)_(.+)$/.exec(
      key
    )
  return match && { field: match[1] as RotationDocumentField, id: match[2]! }
}

/**
 * Drafts as they are typed, saved to the team when the writer closes, the page is left or typing
 * stops for a while: saving one changes the team, which re-renders its whole page, so a keystroke must
 * not save it. Read and followed as if saved.
 */
const pendingDrafts = new Map<
  string,
  { database: Database; value: string | null }
>()

const draftListeners = new Set<() => void>()

let draftTimer: ReturnType<typeof setTimeout> | undefined

const DRAFT_SAVE_MS = 30_000

export function saveDrafts() {
  clearTimeout(draftTimer)
  const drafts = [...pendingDrafts]
  pendingDrafts.clear()
  for (const [key, { database, value }] of drafts) {
    const rotation = rotationField(key)!
    database.teams.setRotationField(rotation.id, rotation.field, value)
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', saveDrafts)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveDrafts()
  })
}

const isDraftField = (rotation: ReturnType<typeof rotationField>) =>
  rotation?.field === 'Draft' || rotation?.field === 'OpenerDraft'

function readLocal(key: string): string | null {
  try {
    return typeof globalThis.localStorage?.getItem === 'function'
      ? globalThis.localStorage.getItem(key)
      : null
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) {
      if (typeof globalThis.localStorage?.removeItem === 'function')
        globalThis.localStorage.removeItem(key)
    } else if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(key, value)
    }
  } catch {
    // storage unavailable
  }
}

export function readStored(database: Database, key: string): string | null {
  const pending = pendingDrafts.get(key)
  if (pending) return pending.value
  const rotation = rotationField(key)
  return rotation
    ? (database.teams.getRotationField(rotation.id, rotation.field) ?? null)
    : readLocal(key)
}

export function writeStored(
  database: Database,
  key: string,
  value: string | null
) {
  const rotation = rotationField(key)
  if (rotation && isDraftField(rotation)) {
    pendingDrafts.set(key, { database, value })
    for (const listener of draftListeners) listener()
    clearTimeout(draftTimer)
    draftTimer = setTimeout(saveDrafts, DRAFT_SAVE_MS)
    return
  }
  if (rotation) {
    database.teams.setRotationField(rotation.id, rotation.field, value)
    return
  }
  writeLocal(key, value)
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(storageEvent))
}

/** Saves the rotation's timing settings (the page's Rotations setting writes it directly) */
export function saveRotationTiming(
  database: Database,
  teamId: string,
  timing: RotationTimingSettings
) {
  writeStored(database, timingKey(teamId), JSON.stringify(timing))
}

export function useStored(key: string) {
  const database = useDatabase()
  const subscribe = useCallback(
    (onChange: () => void) => {
      const rotation = rotationField(key)
      if (rotation) {
        const unfollow = database.teams.follow(
          rotation.id.replace(/_kqm$/, ''),
          onChange
        )
        if (!isDraftField(rotation)) return unfollow
        draftListeners.add(onChange)
        return () => {
          unfollow()
          draftListeners.delete(onChange)
        }
      }
      window.addEventListener(storageEvent, onChange)
      return () => window.removeEventListener(storageEvent, onChange)
    },
    [database, key]
  )
  return useFollowed(subscribe, () => readStored(database, key))
}

/**
 * The rotation in use, not what is typed since: for what only plays it (the page, its fight and
 * energy), which then does not re-render on every key typed in the writer
 */
export function useAppliedRotation(teamId: string) {
  const savedText = useStored(storageKey(teamId)) ?? ''
  const useAttacks = useStored(manualAttacksKey(teamId)) === '1'
  return useAttacks ? '' : savedText
}

/**
 * Puts a rotation in the writer as what was typed (a draft, used once it is applied), without the
 * page following the draft (`useRotationText` does)
 */
export function setRotationDraft(
  database: Database,
  rid: string,
  text: string
) {
  const saved = readStored(database, storageKey(rid)) ?? ''
  writeStored(database, draftKey(rid), text === saved ? null : text)
}

/** Puts an opener in the writer as what was typed, as `setRotationDraft` does a rotation */
export function setOpenerDraft(
  database: Database,
  rid: string,
  opener: string
) {
  const saved = readStored(database, openerKey(rid)) ?? ''
  writeStored(database, openerDraftKey(rid), opener === saved ? null : opener)
}

/** The rotation in use, and what was typed since (a draft, kept until it is used or reverted) */
export function useRotationText(teamId: string) {
  const database = useDatabase()
  const savedText = useStored(storageKey(teamId)) ?? ''
  const applied = useAppliedRotation(teamId)
  const draft = useStored(draftKey(teamId))
  const text = draft ?? savedText
  const setText = useCallback(
    (value: string) =>
      writeStored(
        database,
        draftKey(teamId),
        value === savedText ? null : value
      ),
    [database, teamId, savedText]
  )
  return { applied, text, setText, isDraft: text !== applied }
}

/** The settings the rotation plays with besides its text: opener, timing (swap) edits, frame data */
export function useRotationSettings(teamId: string) {
  const opener = useStored(openerKey(teamId)) ?? ''
  const timingRaw = useStored(timingKey(teamId))
  const frameRaw = useStored(frameDataKey)
  const timing = useMemo(() => parseTiming(timingRaw), [timingRaw])
  const frameData = useMemo(() => parseFrameData(frameRaw), [frameRaw])
  const edited =
    !!opener.trim() ||
    timing.swapFrames !== undefined ||
    timing.rotations !== undefined ||
    timing.playerSkill !== undefined ||
    Object.keys(timing.edits).length > 0 ||
    Object.values(frameData).some((m) => Object.keys(m ?? {}).length > 0)
  return { opener, timing, frameData, edited }
}

export type Database = ReturnType<typeof useDatabase>

/** The team's rotations as they are now, both tabs' with their settings: puts them back */
export function keepRotations(database: Database, teamId: string) {
  const { teamOpt, rotationDocuments } = structuredClone(
    database.teams.get(teamId)!
  )
  return () => {
    database.teams.set(teamId, { teamOpt, rotationDocuments })
  }
}

/** A tab's attacks as saved: Team optimize's, or the KQM tab's own (`kqmRotationView`) */
export function scopeAttacks(
  database: Database,
  teamId: string,
  kqm?: boolean
) {
  const teamOpt = database.teams.get(teamId)?.teamOpt
  return (teamOpt && (kqm ? kqmRotationView(teamOpt) : teamOpt).attacks) ?? {}
}

/** The state using a rotation changes, to put back with Undo */
export interface WriterUndo {
  teamOpt: TeamOpt | undefined
  teamConditional: unknown
  charConditionals: Record<string, unknown>
  storage: Record<string, string | null>
  /** The attacks right after applying: Undo only while they are still these */
  after: string
  /** There was a rotation before (Replace, not Add) */
  replaced: boolean
  /** Its attacks had been changed by hand since the rotation was played: those changes are gone */
  handEdits: boolean
  /** The KQM tab's rotation */
  kqm: boolean
}

export function restoreWriterUndo(
  database: Database,
  teamId: string,
  undo: WriterUndo
) {
  database.teams.set(teamId, (team) => {
    team.teamOpt = undo.teamOpt
    team.conditional = undo.teamConditional as typeof team.conditional
  })
  for (const [id, conditional] of Object.entries(undo.charConditionals))
    database.teamChars.set(id, (teamChar) => {
      teamChar.conditional = conditional as typeof teamChar.conditional
    })
  for (const [key, value] of Object.entries(undo.storage))
    writeStored(database, key, value)
}
