import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { RotationPlayed } from '@genshin-optimizer/gi/rotation-search'
import {
  loggedFailure,
  NoFirstBuilds,
} from '@genshin-optimizer/gi/rotation-search'
import { memberSetKey } from '@genshin-optimizer/gi/team-play'
import { holdDatabases, showUndoToast } from '@genshin-optimizer/gi/ui'
import { countRun } from '@genshin-optimizer/gi/usage'
import { useSyncExternalStore } from 'react'
import { startVersionRun } from './kqmVersionRun'
import type {
  SearchToken,
  VersionFound,
  VersionSearch,
  VersionSearchView,
  VersionSite,
} from './kqmVersionSearch'
import {
  countFoundFirst,
  searchVersionRotation,
  tryVersionRotation,
} from './kqmVersionSearch'
import { versionRoot, versionsOf } from './kqmVersions'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import { cancelKqmRun, kqmRunEnd, kqmSummaryFresh } from './useKqmRun'

/*
 * What the teams of a family wait for, one at a time (a run and a search each use every thread they
 * may), in the background of whichever page is shown
 */

/** A version's KQM run… */
export interface VersionJob {
  id: string
  /** …or its best rotation looked for, with its builds… */
  search?: VersionSearch
  /** …or a rotation found for the same members, to have if it is better than its own */
  tries?: RotationPlayed
}

/** The versions' work, as the pages show it */
export interface VersionWork {
  /** The one under way first */
  jobs: readonly VersionJob[]
  /** Those of this round that are through */
  done: readonly VersionJob[]
  /** How many `tries` there will be once the searches are through */
  triesToCome: number
  /** Told to stop: it ends with the best rotation of the search under way */
  isStopping: boolean
}

/** The search under way, as its row and the panel's foot show it */
export interface VersionSearchNow extends VersionSearchView {
  id: string
  seconds: number
}

const idle: VersionWork = {
  jobs: [],
  done: [],
  triesToCome: 0,
  isStopping: false,
}
const queue: VersionJob[] = []
let site: VersionSite | undefined
let current: VersionJob | undefined
let token: SearchToken = { stopped: false, cancelled: false }
let done: VersionJob[] = []
let isWorking = false
let isStopping = false
let work = idle
let searching: VersionSearchNow | undefined
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** What a search takes beside its time (s): builds to begin with, and the last ones */
let extraSeconds = 10
/** What a run takes (s) */
let runSeconds = 4
const secondsOf = ({ search }: VersionJob) =>
  search ? search.seconds + extraSeconds : runSeconds

/** About how long this many searches take (s) */
export const searchesSeconds = (count: number, seconds: number) =>
  count * (seconds + extraSeconds)

const sumSeconds = (jobs: readonly VersionJob[]) =>
  jobs.reduce((sum, job) => sum + secondsOf(job), 0)

/** About how long what is left takes (s), and how much of the round is through (0 to 1) */
export function versionTime(
  { jobs, done, triesToCome }: VersionWork,
  now: VersionSearchNow | undefined
) {
  const ahead = sumSeconds(jobs) + triesToCome * runSeconds
  const gone =
    now?.began && jobs[0]
      ? Math.min(secondsOf(jobs[0]), (Date.now() - now.began) / 1000)
      : 0
  const before = sumSeconds(done)
  return {
    left: ahead - gone,
    share: (before + gone) / Math.max(1, before + ahead),
  }
}

const kindOf = ({ search, tries }: VersionJob) =>
  search ? 'search' : tries ? 'tries' : 'run'

/** What the one under way is, and its place among those of its kind in this round */
export function versionStage({ jobs, done, triesToCome }: VersionWork) {
  const kind = kindOf(jobs[0] ?? {})
  const count = (all: readonly VersionJob[]) =>
    all.filter((job) => kindOf(job) === kind).length
  const before = count(done)
  return {
    kind,
    at: before + 1,
    total: before + count(jobs) + (kind === 'tries' ? triesToCome : 0),
  }
}

/*
 * What waits, kept for this browser tab: a page loaded again (an update, a reload) can go on with it
 */
const savedKey = (database: ArtCharDatabase) =>
  `kqmVersionJobs:${database.dbIndex}`
function save(database: ArtCharDatabase, jobs: readonly VersionJob[]) {
  try {
    if (jobs.length)
      sessionStorage.setItem(savedKey(database), JSON.stringify(jobs))
    else sessionStorage.removeItem(savedKey(database))
  } catch {
    // storage unavailable
  }
}
/** What was still waiting when the page was loaded again, of a family's teams there still are */
export function interruptedVersionJobs(
  database: ArtCharDatabase,
  rootId: string
): VersionJob[] {
  if (isWorking) return []
  try {
    const saved = JSON.parse(sessionStorage.getItem(savedKey(database)) ?? '[]')
    const family = [rootId, ...versionsOf(database, rootId)]
    return Array.isArray(saved)
      ? saved.filter((job) => family.includes(job?.id))
      : []
  } catch {
    return []
  }
}
export function forgetInterruptedJobs(database: ArtCharDatabase) {
  if (isWorking) return
  save(database, [])
  emit()
}

/** The searches of one line-up end with their best rotation tried on the teams before the last */
function countTriesToCome(jobs: readonly VersionJob[]) {
  if (isStopping) return 0
  const lineups = new Set(jobs.filter((j) => j.search).map(lineupOf))
  const isTheirs = (job: VersionJob) => job.search && lineups.has(lineupOf(job))
  return [...done, ...jobs].filter(isTheirs).length - lineups.size
}

function notify() {
  const jobs = [...(current ? [current] : []), ...queue]
  work = jobs.length
    ? { jobs, done, triesToCome: countTriesToCome(jobs), isStopping }
    : idle
  if (site) save(site.database, jobs)
  emit()
}
function showSearch(next: VersionSearchNow) {
  searching = next
  emit()
}

/* What searches found in this visit, and what puts back the rotations before */
const founds = new Map<string, VersionFound>()
/** What a version's last search found, while it still has that rotation */
function foundIn(database: ArtCharDatabase, id: string) {
  const found = founds.get(id)
  if (!found) return undefined
  const { text, opener } = writtenRotationOf(database, kqmRotationId(id))
  return found.rotation.text === text &&
    (found.rotation.opener?.text ?? '') === opener
    ? found
    : undefined
}
/** What the last search did for a version in this visit: a new rotation, or nothing beat its own */
export function searchedFor(database: ArtCharDatabase, id: string) {
  const found = foundIn(database, id)
  return found && (found.isNew ? 'found' : 'kept')
}
/** Puts back the rotation (and its run) a version had before the search */
export function undoFoundRotation(database: ArtCharDatabase, id: string) {
  const found = foundIn(database, id)
  founds.delete(id)
  found?.undo()
  emit()
}
/** `before`: what an earlier search had put there; Undo then goes back to before both */
function keepFound(id: string, found: VersionFound, before?: VersionFound) {
  founds.set(id, {
    ...found,
    isNew: found.isNew || !!before?.isNew,
    undo: () => {
      found.undo()
      before?.undo()
    },
  })
}

/** The best rotation found for each line-up in this round, and the teams it was looked for with */
type Lineups = Map<string, { rotation: RotationPlayed; ids: string[] }>
const lineupOf = ({ id, search }: VersionJob) => {
  const keys = site?.database.teams
    .get(id)
    ?.loadoutData.flatMap(
      (d) => site!.database.teamChars.get(d?.teamCharId)?.key ?? []
    )
  return `${memberSetKey(keys ?? [])}:${search?.main ?? ''}`
}

/** One search, from the best rotation its line-up has so far; the last of them is for all of them */
async function runSearch(
  { database, gender, i18n }: VersionSite,
  job: VersionJob & { search: VersionSearch },
  lineups: Lineups
) {
  const { id, search } = job
  const own = token
  const rootId = versionRoot(database, id)
  const fresh = [rootId, ...versionsOf(database, rootId)].filter((x) =>
    kqmSummaryFresh(database, x)
  )
  if (countFoundFirst(database, rootId))
    for (const x of fresh)
      if (!queue.some((j) => j.id === x) && x !== id) queue.push({ id: x })
  const lineup = lineupOf(job)
  const before = lineups.get(lineup)
  const began = Date.now()
  const showNow = (view: VersionSearchView) => {
    if (token === own) showSearch({ id, seconds: search.seconds, ...view })
  }
  showNow({})
  let found: VersionFound | undefined
  try {
    found = await searchVersionRotation({ database, gender, i18n }, id, {
      ...search,
      seed: before?.rotation,
      token: own,
      onView: showNow,
    })
  } catch (e) {
    if (!(e instanceof NoFirstBuilds)) loggedFailure(e)
  }
  const wasStopped = own.stopped
  // (its run is all that is left: Stop ends that at once)
  own.stopped = true
  if (!own.cancelled) {
    showNow({ ...searching, phase: 'finishing' })
    // (no rotation found, or its settings changed meanwhile: a run says what it has, or why not)
    if (!found?.hasRun) await startVersionRun(database, gender, i18n, id)
    // (builds found in a hurry: its run goes on from them)
    await kqmRunEnd(database, id)
  }
  if (!found || own.cancelled) return found
  if (!wasStopped)
    extraSeconds = Math.max(2, (Date.now() - began) / 1000 - search.seconds)
  const { rotation } = found
  const ids = [...(before?.ids ?? []), id]
  lineups.set(lineup, { rotation, ids })
  if (!isStopping && !queue.some((j) => j.search && lineupOf(j) === lineup))
    for (const x of ids.slice(0, -1)) queue.push({ id: x, tries: rotation })
  return found
}

async function runJob(own: VersionSite, job: VersionJob, lineups: Lineups) {
  const { database, gender, i18n } = own
  const { id, search, tries } = job
  if (search) return runSearch(own, { ...job, search }, lineups)
  if (tries) return tryVersionRotation(own, id, tries, token)
  const began = Date.now()
  const runToken = token
  await startVersionRun(database, gender, i18n, id)
  if (!runToken.cancelled)
    runSeconds = Math.min(30, Math.max(1, (Date.now() - began) / 1000))
  return undefined
}

const cancelCurrent = () => {
  token.cancelled = true
  if (current && site) cancelKqmRun(site.database, current.id)
}

/** Says what was found once all of it is through, with Undo for all of it */
function tellFound({ database, i18n }: VersionSite, ids: readonly string[]) {
  const name = database.teams.get(ids[0])?.name ?? ''
  showUndoToast({
    message:
      ids.length === 1
        ? i18n.t('page_team:teamOpt.versions.foundOne', {
            defaultValue: 'Rotation found for {{name}}',
            name,
          })
        : i18n.t('page_team:teamOpt.versions.foundMany', {
            defaultValue: 'Rotations found for {{count}} teams',
            count: ids.length,
          }),
    undo: () => {
      for (const id of ids) undoFoundRotation(database, id)
    },
  })
}

async function workOff() {
  const { database } = site!
  const endRun = countRun('variants')
  const lineups: Lineups = new Map()
  const ids = new Set<string>()
  while (queue.length && site!.database === database) {
    const own = site!
    const job = queue.shift()!
    current = job
    token = { stopped: false, cancelled: false }
    notify()
    // (deleted on any page: there is nothing to look for any more)
    const stopFollowing = database.teams.follow(job.id, () => {
      if (!database.teams.get(job.id)) cancelCurrent()
    })
    try {
      if (database.teams.get(job.id)) {
        const before = foundIn(database, job.id)
        const found = await runJob(own, job, lineups)
        if (found) {
          keepFound(job.id, found, before)
          if (found.isNew) ids.add(job.id)
        }
        await kqmRunEnd(database, job.id)
      }
    } catch (e) {
      loggedFailure(e)
    }
    stopFollowing()
    searching = undefined
    done = [...done, job]
  }
  current = undefined
  done = []
  endRun(token.stopped || token.cancelled ? 'stopped' : 'done')
  // (another database's by now)
  if (queue.length) return workOff()
  isWorking = false
  isStopping = false
  notify()
  if (ids.size && site!.database === database) tellFound(site!, [...ids])
}

/**
 * Runs the teams' KQM builds, or looks for their best rotations, one after another. One that waits
 * already is done as asked now; those of the same members one after another. A run of the one under
 * way adds nothing, unless that one was told to end (`dropVersionJobs`). What another database (one
 * swapped or imported since) waited for ends.
 */
export function queueVersionJobs(
  own: VersionSite,
  jobs: readonly VersionJob[]
) {
  if (site && site.database !== own.database) {
    queue.length = 0
    cancelCurrent()
  }
  site = own
  for (const job of jobs) {
    const at = queue.findIndex((j) => j.id === job.id)
    if (at >= 0) queue[at] = job
    else if (job.id !== current?.id || job.search || token.cancelled)
      queue.push(job)
  }
  const order = [...new Set(queue.map(lineupOf))]
  queue.sort((a, b) => order.indexOf(lineupOf(a)) - order.indexOf(lineupOf(b)))
  isStopping = false
  notify()
  if (isWorking || !queue.length) return
  isWorking = true
  const letGo = holdDatabases()
  void workOff().finally(letGo)
}

const leaveQueue = (ids: readonly string[]) => {
  for (let i = queue.length - 1; i >= 0; i--)
    if (ids.includes(queue[i].id)) queue.splice(i, 1)
}

/**
 * Stops these teams' work (all of it without `ids`): those waiting, and the one under way. A search
 * that has something ends with that; again, or with nothing found yet, at once. The others go on.
 */
export function stopVersionJobs(
  ids: readonly string[] = work.jobs.map((job) => job.id)
) {
  leaveQueue(ids)
  if (current && ids.includes(current.id)) {
    const { phase } = searching ?? {}
    if (phase && phase !== 'firstBuilds' && !token.stopped) {
      token.stopped = true
      isStopping = !queue.length
    } else cancelCurrent()
  }
  notify()
}

/** These teams wait for nothing more, and are left as they are (deleted, or changed by hand) */
export function dropVersionJobs(ids: readonly string[]) {
  leaveQueue(ids)
  if (current && ids.includes(current.id)) cancelCurrent()
  notify()
}

export const useVersionWork = (): VersionWork =>
  useSyncExternalStore(subscribe, () => work)

/** The search under way, if one is (`id`: only that team's) */
export const useVersionSearch = (id?: string): VersionSearchNow | undefined =>
  useSyncExternalStore(subscribe, () =>
    id === undefined || searching?.id === id ? searching : undefined
  )
