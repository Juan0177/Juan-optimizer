import { kqmRunner } from '@genshin-optimizer/engine/optimizers/kqm'
import { openerTiming } from '@genshin-optimizer/engine/optimizers/rotation'
import { firstRotations, openerCounted } from '@genshin-optimizer/engine/sim'
import { parseFrameData, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { applyFoundRotation, searchSettingsKey } from './foundRotation'
import { syncVersion, versionsOf } from './kqmVersions'
import { likelyMain } from './likelyMain'
import { memberNamesOf } from './memberNames'
import type { FoundRun, RotationPlayed } from './rotationSearchSource'
import { kqmBuilds } from './rotationSearchSource'
import { searchSettings, startRotationSearch } from './rotationSearchStart'
import type { FoundRotation, SearchStage } from './rotationSearchView'
import { LONGEST_ROTATION, listedRotations } from './rotationSearchView'
import {
  frameDataKey,
  kqmRotationId,
  readStored,
  savedTimingOf,
  writtenRotationOf,
} from './rotationStore'
import { rememberSearch } from './useRotationSearch'
import { kqmRunTeamOpt } from './useTeamOpt'

export interface VersionSite {
  database: ArtCharDatabase
  gender: GenderKey
  i18n: i18n
}

/** How a version's rotation is looked for */
export interface VersionSearch {
  /** Who plays on the field; absent: the likeliest */
  main?: CharacterKey
  /** How long it may take (s), once it has builds to play with */
  seconds: number
}

/** Told to stop, a search takes the best it has; cancelled, it leaves the version as it was */
export interface SearchToken {
  stopped: boolean
  cancelled: boolean
}

/** A search as it goes: what it is at, when its time began (none: not yet), and its best DPS */
export interface VersionSearchView {
  phase?: SearchStage['phase']
  began?: number
  dps?: number
}

/** A rotation a version was given, and what puts back the one before */
export interface VersionFound {
  rotation: RotationPlayed
  /** It is another than it had */
  isNew: boolean
  /** Its builds are the version's last run; else (its settings changed meanwhile) it is to run */
  hasRun: boolean
  undo: () => void
}

/** A version's KQM tab as a search takes it */
function tabOf({ database, gender, i18n }: VersionSite, teamId: string) {
  const rid = kqmRotationId(teamId)
  const { text, opener } = writtenRotationOf(database, rid)
  const timing = savedTimingOf(database, rid)
  const saved = {
    opener: opener.trim(),
    timing,
    frameData: parseFrameData(readStored(database, frameDataKey)),
  }
  const names = memberNamesOf(teamOptMembers(database, teamId), i18n, gender)
  const stored = database.teams.get(teamId)?.teamOpt
  const own: RotationPlayed = {
    text,
    opener: { text: saved.opener, counted: openerCounted(timing) },
  }
  return {
    args: {
      database,
      gender,
      teamId,
      names,
      teamOpt: searchSettings('kqm', kqmRunTeamOpt(stored)),
      saved,
    },
    own,
    settings: searchSettingsKey(database, teamId, 'kqm', saved),
  }
}
type VersionTab = ReturnType<typeof tabOf>

const isSame = (a: RotationPlayed, b: RotationPlayed) =>
  a.text === b.text &&
  (a.opener?.text.trim() ?? '') === (b.opener?.text.trim() ?? '')

/** The version's own, unless its builds can't charge it: however long, only a better one takes over */
const toBeat = (yours: FoundRotation | undefined) =>
  yours?.short ? undefined : yours

/** With builds found in a hurry: the tab's run may find better ones */
const isUnfinished = ({ run }: { run?: FoundRun }) =>
  run?.tab === 'kqm' && !!run.isUnfinished

/** A rotation's builds with a version's settings, unless it can't be played with any */
async function buildsFor(
  { args }: VersionTab,
  rotation: RotationPlayed,
  isCancelled: () => boolean
) {
  const runner = kqmRunner(args.database)
  try {
    const find = kqmBuilds({ ...args, runner, attackStates: () => undefined })
    const built = await find(rotation, { isCancelled })
    return built && 'next' in built
      ? { ...rotation, dps: built.next.shown.dps, run: built.run }
      : undefined
  } finally {
    runner.release()
  }
}

/**
 * Makes a rotation found for a version its own, with its builds. One changed or deleted since
 * (`tab`: the version as it was) keeps what it has: undefined
 */
async function takeRotation(
  { database, gender, i18n }: VersionSite,
  { args: { teamId, saved }, own, settings }: VersionTab,
  { run, ...rotation }: RotationPlayed & { run?: FoundRun }
): Promise<VersionFound | undefined> {
  const { text, opener } = writtenRotationOf(database, kqmRotationId(teamId))
  if (
    !database.teams.get(teamId) ||
    !isSame(own, { text, opener: { text: opener } })
  )
    return undefined
  const hasRun =
    !!run && searchSettingsKey(database, teamId, 'kqm', saved) === settings
  const undo = await applyFoundRotation({
    database,
    gender,
    i18n,
    teamId,
    tab: 'kqm',
    rotation,
    saved,
    run: hasRun ? run : undefined,
    adoptTeamRun: () => () => undefined,
  })
  return undo && { rotation, isNew: !isSame(rotation, own), hasRun, undo }
}

/**
 * Looks for a version's best rotation, its first rotation and its builds with it, and makes them
 * its own. It starts from the one written, or from one found for the same members (`seed`), and
 * the one written stays when nothing beats it. Undefined: cancelled, or changed by hand meanwhile.
 */
export async function searchVersionRotation(
  site: VersionSite,
  teamId: string,
  {
    main,
    seconds,
    seed,
    token,
    onView,
  }: VersionSearch & {
    seed?: RotationPlayed
    token: SearchToken
    onView: (view: VersionSearchView) => void
  }
): Promise<VersionFound | undefined> {
  const { database, gender, i18n } = site
  syncVersion(database, teamId, { i18n, gender })
  const tab = tabOf(site, teamId)
  const { args, own } = tab
  const from = seed ?? own
  const isCancelled = () => token.cancelled
  const view: VersionSearchView = {}
  const show = (next: VersionSearchView) =>
    onView({ ...Object.assign(view, next) })
  const saved = { ...args.saved, opener: from.opener?.text ?? '' }
  const searched = {
    main: main ?? likelyMain(from.text, args.names),
    counted: openerCounted(saved.timing),
  }
  const start = Date.now()
  const outcome = await startRotationSearch({
    ...args,
    ...searched,
    tab: 'kqm',
    text: from.text,
    saved,
    longest: LONGEST_ROTATION,
    seconds,
    isStopped: () => token.stopped,
    isCancelled,
    onStage: ({ phase }) => show({ phase }),
    onStarted: () => show({ began: Date.now() }),
    onView: ({ found, yours }) =>
      show({
        dps: Math.max(found[0]?.dps ?? 0, toBeat(yours)?.dps ?? 0),
      }),
  })
  if (token.cancelled) return undefined
  const { found, yours } = outcome
  let best: (RotationPlayed & { dps: number; run?: FoundRun }) | undefined =
    listedRotations(found, toBeat(yours), 1)[0] ?? yours ?? found[0]
  if (!best) return undefined
  if (seed && own.text.trim() && !isSame(seed, own)) {
    const built = await buildsFor(tab, own, isCancelled)
    // (compared with builds found in as much time)
    if (built && built.dps > best.dps && isUnfinished(best))
      best = (await buildsFor(tab, best, isCancelled)) ?? best
    if (token.cancelled) return undefined
    if (built && built.dps > best.dps) best = built
  }
  rememberSearch(database, {
    ...searched,
    teamId,
    saved,
    text: from.text,
    outcome,
    run: { start: view.began ?? start, end: Date.now(), budget: seconds },
  })
  const { text, opener, run } = best
  return takeRotation(site, tab, { text, opener, run })
}

/**
 * Whether a rotation found for the same members, at other constellations or weapons, is better for
 * a version than its own: then it is made its own
 */
export async function tryVersionRotation(
  site: VersionSite,
  teamId: string,
  rotation: RotationPlayed,
  token: SearchToken
): Promise<VersionFound | undefined> {
  const { database } = site
  const tab = tabOf(site, teamId)
  const last = database.teamKqmResults.getSummary(teamId)
  if (isSame(rotation, tab.own) || !last?.rotationTime) return undefined
  const built = await buildsFor(tab, rotation, () => token.cancelled)
  if (!built || token.cancelled) return undefined
  const { dps, ...found } = built
  return dps > last.total / last.rotationTime
    ? takeRotation(site, tab, found)
    : undefined
}

/**
 * With the first few rotations counted and no first rotation written in the family, those a search
 * finds are counted as the first of them, as each team's own first one was. Whether that changed
 * the family's timing.
 */
export function countFoundFirst(database: ArtCharDatabase, rootId: string) {
  const rid = kqmRotationId(rootId)
  const timing = savedTimingOf(database, rid)
  const hasFirst = (id: string) =>
    !!writtenRotationOf(database, kqmRotationId(id)).opener.trim()
  if (
    firstRotations(timing) === undefined ||
    openerCounted(timing) ||
    [rootId, ...versionsOf(database, rootId)].some(hasFirst)
  )
    return false
  database.teams.setRotationField(
    rid,
    'Timing',
    JSON.stringify(openerTiming(timing, { text: '', counted: true }))
  )
  return true
}
