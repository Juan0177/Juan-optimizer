import { hasNews, isChanged, isMuchGone, isReplaced } from './compare'
import { type Device, type Held, isSameHeld } from './device'
import { digest } from './digest'
import { type Drive, DriveError, LISTED_AFTER } from './drive'
import {
  aboutOf,
  editedAt,
  hasSameData,
  isEmpty,
  lastEditOf,
  type Texts,
} from './entries'
import { History, type Together } from './history'
import { merged, withChanges } from './merge'
import {
  type Base,
  baseOf,
  isReadAnew,
  type Notes,
  note,
  noteCutOff,
  ownIn,
  remember,
  stateOf,
} from './notes'
import { pack, unpack } from './pack'
import { sendRuns, timed } from './sendRuns'
import { readsAllOf, siteForBoth } from './site'
import type { SlotState } from './store'
import type { RunsMemory } from './syncRuns'
import {
  type About,
  allIn,
  headsOf,
  isAmong,
  isRelated,
  type Loss,
  lineOf,
  newestFirst,
  newestOfEach,
  newVersionId,
  newWriter,
  outdated,
  relatedToFirst,
  SLOTS,
  type Slot,
  type Version,
  writerOf,
} from './versions'

/*
 * One round of the sync. For each database: what Drive has that this device has not seen yet is put
 * together with what changed here since the last round (`history.ts`, `merge.ts`), saved as a new
 * version when that is something new, and taken in here.
 *
 * Each step is noted before the next one: a round can end anywhere (the page is closed, the
 * connection is lost), and the next one goes on from there. What was not taken in yet is known as
 * such (`behind`), and is not mistaken for something changed here.
 */

export interface Env {
  account: string
  /** This site (see `site.ts`) and device */
  site: string
  deviceName: string
  drive: Pick<
    Drive,
    | 'versions'
    | 'hasNews'
    | 'read'
    | 'save'
    | 'remove'
    | 'has'
    | 'runs'
    | 'listedRuns'
    | 'saveRun'
  >
  device: Device
  notes: Notes
  now(): number
  /** The last round's texts of the active database (they are nearly all its own) */
  recent: Map<Slot, Base & { state: SlotState }>
  asked: Map<Slot, Asked>
  runs: RunsMemory
}

/** This device and Drive have different databases in a slot: which one is it to be */
export type Choice = 'both' | 'drive' | 'device'
export interface Question {
  slot: Slot
  here: About
  drive: About & Pick<Version, 'device'>
  /** The slots with nothing in them: the one here moves to the first of them with `both` */
  free: readonly Slot[]
}
/** A question, and the two it is about: until one is changed it is the same, and none is read again */
interface Asked {
  question: Question
  held: Held
  heads: string
}

/** What other devices changed was taken in */
export interface Taken {
  /** The device it is from (none: it is no news to the player) */
  from: string
  /** Much of what was here is gone with it */
  isMuchGone: boolean
  /** Something changed here gave way to it: what this device had is among the earlier versions */
  isReplaced: boolean
}

export type SlotResult =
  /** Nothing to do */
  | 'same'
  | 'sent'
  | Taken
  | { question: Question }
  /** Drive has something to take in, but the player is in the middle of something */
  | 'waiting'
  /** Its copy is no longer in Drive */
  | 'gone'
  /** Saved by a newer version of the site */
  | 'newer'
  /** An error that is not Drive's */
  | 'failed'

/** Old versions removed in one round */
const REMOVED_AT_ONCE = 10
/** What was set aside no longer ago is not again when a round goes on from there */
const SAME_ROUND = 24 * 60 * 60_000

export async function syncAll(
  env: Env,
  choices: ReadonlyMap<Slot, Choice> = new Map()
): Promise<Map<Slot, SlotResult>> {
  const results = new Map<Slot, SlotResult>(
    SLOTS.map((slot) => [slot, 'waiting'])
  )
  if (!(await env.device.isCurrent())) return results
  await noteCutOff(env.device, env.notes, SLOTS)
  const versions = await env.drive.versions()
  const states = await Promise.all(
    SLOTS.map((slot) => stateOf(env, slot, versions))
  )
  if (!states.some(Boolean) && !(await openLastUsed(env, versions)))
    return results
  // (the answered ones first: what goes to a free slot is saved from there in this round)
  const order = [...SLOTS].sort(
    (a, b) => Number(choices.has(b)) - Number(choices.has(a))
  )
  for (const slot of order)
    results.set(
      slot,
      await syncSlot(
        env,
        slot,
        versions,
        states[SLOTS.indexOf(slot)],
        choices.get(slot)
      ).catch(failed)
    )
  await tidy(env, versions, results)
  return results
}

/** What goes wrong with one database does not keep the others from it. Drive fails for all of them */
function failed(error: unknown): SlotResult {
  if (error instanceof DriveError) throw error
  console.error(error)
  return 'failed'
}

/**
 * A new device, with nothing in its database, opens on the one last used on another device. False:
 * it is to, once the player is not in the middle of something
 */
async function openLastUsed(
  { device }: Env,
  versions: readonly Version[]
): Promise<boolean> {
  const [last] = versions
    .filter(({ isInUse, isAside }) => isInUse && !isAside)
    .sort(newestFirst)
  if (!last || last.slot === device.activeSlot()) return true
  for (const slot of [last.slot, device.activeSlot()])
    if (!isEmpty(device.read(slot).texts)) return true
  if (!(await device.isFree())) return false
  await device.use(last.slot)
  return true
}

const isDone = (result: SlotResult | undefined) =>
  result === 'sent' || (typeof result === 'object' && 'from' in result)
/** Whether a database is here and in Drive with all that either had */
export const isInOrder = (result: SlotResult | undefined) =>
  result === 'same' || isDone(result)

/** Removes what is no longer kept, after a round that did something */
async function tidy(
  { drive }: Env,
  versions: readonly Version[],
  results: ReadonlyMap<Slot, SlotResult>
) {
  if (![...results.values()].some(isDone)) return
  const old = SLOTS.flatMap((slot) => outdated(versions, slot))
  for (const version of old.slice(0, REMOVED_AT_ONCE))
    await drive.remove(version).catch(() => undefined)
}

async function syncSlot(
  env: Env,
  slot: Slot,
  versions: readonly Version[],
  state: SlotState | undefined,
  choice: Choice | undefined
): Promise<SlotResult> {
  const { device } = env
  const heads = headsOf(versions, slot)
  if (heads.some((head) => head.dbVersion > device.dbVersion())) return 'newer'
  const held = device.read(slot)
  const asked = env.asked.get(slot)
  if (!choice && asked?.heads === idsOf(heads) && isSameHeld(asked.held, held))
    return {
      question: { ...asked.question, free: freeSlots(device, versions) },
    }
  if (!state) return firstSync(env, slot, held, versions, choice)

  if (!heads.length && !(await isInDrive(env, state))) return 'gone'
  const unseen = heads.filter((head) => !isAmong(head, state.has))
  const related = unseen.filter((head) => isRelated(allIn(head), state.has))
  // (another device began with its own database at the same time: looked at once this one's changes
  // are all taken in)
  const isOther = !!unseen.length && !related.length && !state.behind
  const missed = isOther ? relatedToFirst(unseen) : related
  const isAsNoted =
    !missed.length &&
    !state.behind &&
    !state.isCutOff &&
    !isReadAnew(state, env)
  if (isAsNoted && state.copy && state.copy === (await copyDigest(held)))
    return 'same'

  const base = await baseOf(env, slot, state, held)
  // (what the pages did by themselves is nothing to save: any device does it, and two that have the
  // same team open would answer each other forever)
  const isUntouched = !isChanged(base.before, held.texts, base.byPages)
  if (isUntouched) {
    if (isAsNoted) {
      if (held.copy === undefined) remember(env, slot, state, base)
      else
        await note(env, slot, { ...state, copy: await copyDigest(held) }, base)
      return 'same'
    }
    if (state.behind && !missed.length && !(await device.isFree()))
      return 'waiting'
  }

  const history = historyOf(env, slot, versions, held, { state, base })
  const own = changedHere(state, base, isUntouched ? base.before : held.texts)
  // (a save under this name that this device knows nothing of: its data were copied to another one)
  const isShared = lineOf(versions, slot).some(
    (v) => writerOf(v.id) === state.writer && !isAmong(v, state.has)
  )
  const outcome = {
    held,
    writer: isShared ? newWriter() : state.writer,
    from: missed[0]?.device ?? state.behind?.from,
    state,
  }
  if (isOther) {
    const there = await history.together(missed)
    const next = device.opened(slot, there.texts, device.dbVersion())
    const all = { has: newestOfEach([...own.has, ...there.has]) }
    if (!hasSameData(next, held.texts))
      return pick(env, slot, versions, choice, missed[0], {
        own: {
          ...outcome,
          ...all,
          texts: own.texts,
          next: held.texts,
          site: state.site,
        },
        taken: {
          ...outcome,
          ...all,
          texts: there.texts,
          next,
          site: siteOfAll(missed),
        },
      })
  }

  const { texts, has, isOver } = await history.together(missed, own)
  const next = isAsNoted
    ? held.texts
    : device.opened(slot, texts, device.dbVersion())
  const { isGivenUp, isSetAside } = await keepChanges(env, slot, versions, {
    held,
    next,
    base,
    state,
  })
  return finish(env, slot, {
    ...outcome,
    texts,
    has,
    next,
    site: siteOfAll([state, ...missed]),
    same: isOver
      ? undefined
      : (history.same(texts) ??
        (hasSameData(texts, base.drive) && {
          id: state.version,
          site: state.site,
          file: state.file,
        })),
    // (after a loss, what is changed here may have been changed before it too)
    replaces: isMuchGone(base.drive, texts)
      ? 'most'
      : (isOver || state.isCutOff) && 'some',
    isSetAside: isSetAside || state.behind?.isSetAside,
    // (and what is older here was not changed by the player)
    isReplaced:
      (isGivenUp && !state.isCutOff) || (state.behind?.isReplaced ?? false),
  })
}

/** What Drive has, with what was changed here since the last round */
function changedHere(
  { behind, isCutOff, has }: SlotState,
  { before, drive }: Base,
  now: Texts
): Together {
  const here = isCutOff ? regained(now, before) : now
  if (!behind)
    return { texts: withChanges(drive, before, here), has, isOver: false }
  // (what is still to be taken in is another device's change, not how this site reads it)
  const texts = merged({ origin: before, here, drive })
  return { texts, has, isOver: isReplaced(before, drive, texts) }
}

/**
 * What a database had (`before`), with what is new `here`, where its last changes were lost: what is
 * gone or older here was not undone by the player
 */
function regained(here: Texts, before: Texts) {
  // (where nothing was changed since, all of it is older)
  const older = editedAt(here, lastEditOf(here) - 1)
  return merged({ origin: new Map(), here: older, drive: before })
}

/**
 * Keeps what this device has among the earlier versions where something changed here is not in
 * `next` (`isGivenUp`), and where much of it is gone that Drive no longer has either. Again, where
 * it was done long before that is taken in: what is kept lasts from now on
 */
async function keepChanges(
  env: Env,
  slot: Slot,
  versions: readonly Version[],
  {
    held,
    next,
    base,
    state,
  }: { held: Held; next: Texts; base: Base; state: SlotState }
) {
  const { device } = env
  const read = (texts: Texts) => device.opened(slot, texts, device.dbVersion())
  const isLost = (texts: Texts) => isReplaced(base.before, texts, next)
  // (again as this site opens it: what only reads otherwise then is no loss)
  const isGivenUp = isLost(held.texts) && isLost(read(held.texts))
  const isGone = isMuchGone(held.texts, next)
  const isInDrive = versions.some(({ id }) => id === state.version)
  const isLongAgo =
    !!state.behind?.isSetAside && env.now() - state.savedAt > SAME_ROUND
  const isSetAside = isGivenUp || isLongAgo || (isGone && !isInDrive)
  if (isSetAside)
    await setAside(env, slot, versions, {
      texts: withChanges(base.drive, read(base.drive), held.texts),
      site: state.site,
      replaces: isGone ? 'most' : 'some',
    })
  return { isGivenUp, isSetAside }
}

async function firstSync(
  env: Env,
  slot: Slot,
  held: Held,
  versions: readonly Version[],
  choice: Choice | undefined
): Promise<SlotResult> {
  const { device } = env
  const outcome = { held, writer: newWriter() }
  const own = {
    ...outcome,
    texts: held.texts,
    next: held.texts,
    site: env.site,
  }
  const heads = relatedToFirst(headsOf(versions, slot))
  if (!heads.length)
    return isEmpty(held.texts) ? 'same' : finish(env, slot, { ...own, has: [] })

  const history = historyOf(env, slot, versions, held)
  const { texts, has, isOver } = await history.together(heads)
  const next = device.opened(slot, texts, device.dbVersion())
  const taken: Outcome = {
    ...outcome,
    texts,
    has,
    next,
    site: siteOfAll(heads),
    same: isOver ? undefined : history.same(texts),
    replaces: isOver && 'some',
    from: heads[0].device,
  }
  return isEmpty(held.texts) || hasSameData(held.texts, next)
    ? finish(env, slot, taken)
    : pick(env, slot, versions, choice, heads[0], {
        own: { ...own, has },
        taken,
      })
}

/** Goes on with the one of two different databases that the player chose, or asks which it is to be */
async function pick(
  env: Env,
  slot: Slot,
  versions: readonly Version[],
  choice: Choice | undefined,
  { name, counts, lastEdit, device: from }: Version,
  { own, taken }: { own: Outcome; taken: Outcome }
): Promise<SlotResult> {
  const { device } = env
  const free = freeSlots(device, versions)
  if (!choice || (choice === 'both' && !free.length)) {
    const question = {
      slot,
      here: aboutOf(own.held.texts),
      drive: { name, counts, lastEdit, device: from },
      free,
    }
    const heads = idsOf(headsOf(versions, slot))
    env.asked.set(slot, { question, held: own.held, heads })
    return { question }
  }
  if (!(await device.isFree())) return 'waiting'
  if (choice === 'device')
    return finish(env, slot, { ...own, replaces: 'most' })
  if (choice === 'both') await device.put(free[0], own.held.texts, slot)
  else await setAside(env, slot, versions, { ...own, replaces: 'most' })
  // (where this device had saved its own here: that is in Drive too, and the other one follows it)
  const result = await finish(env, slot, {
    ...taken,
    replaces: own.state ? 'most' : taken.replaces,
    isSetAside: choice === 'drive',
  })
  return typeof result === 'object' && 'from' in result
    ? { ...result, isMuchGone: false }
    : result
}

const idsOf = (versions: readonly Version[]) =>
  versions
    .map(({ id }) => id)
    .sort()
    .join()

function freeSlots(device: Device, versions: readonly Version[]) {
  return SLOTS.filter(
    (slot) =>
      slot !== device.activeSlot() &&
      !headsOf(versions, slot).length &&
      isEmpty(device.read(slot).texts)
  )
}

const siteOfAll = (all: readonly { site: string }[]) =>
  all.map(({ site }) => site).reduce(siteForBoth)

function historyOf(
  { drive, device }: Env,
  slot: Slot,
  versions: readonly Version[],
  held: Held,
  last?: { state: SlotState; base: Base }
) {
  return new History({
    drive,
    line: lineOf(versions, slot),
    last: last && {
      id: last.state.version,
      has: last.state.has,
      texts: last.base.drive,
    },
    here: held.texts,
    upToDate: device.upToDate,
  })
}

interface Outcome {
  held: Held
  /** What Drive is to have, and whose changes that is */
  texts: Texts
  has: readonly string[]
  /** The same as this site opens it: what this device is to have */
  next: Texts
  /** What it takes to read all of `texts` */
  site: string
  /** The version that has just that */
  same?: (Pick<Version, 'id' | 'site'> & Partial<Version>) | false
  /** Under which name a new one is saved */
  writer: string
  /** It takes the place of something that is kept for a while (see `Version.replaces`) */
  replaces?: Loss | false
  /** What this device had is among the earlier versions */
  isSetAside?: boolean
  /** The device whose changes are taken in, and whether one made here gave way to them */
  from?: string
  isReplaced?: boolean
  /** The state that is noted now */
  state?: SlotState
}

/** Saves what is new in Drive, takes in what is new here, and notes each step */
async function finish(
  env: Env,
  slot: Slot,
  {
    held,
    texts,
    has,
    next,
    site,
    same,
    writer,
    replaces,
    isSetAside = false,
    from = '',
    isReplaced = false,
    state,
  }: Outcome
): Promise<SlotResult> {
  const { device } = env
  // (where this site can read it all, as it has it: with what opening it put right)
  if (!same && readsAllOf(env.site, site)) texts = next
  const id = same ? same.id : newVersionId(writer, has, env.now())
  const isNew = !hasSameData(next, held.texts)
  const sent: SlotState = {
    account: env.account,
    mark: await device.mark(),
    signs: device.signs(),
    version: id,
    file: same ? same.file : undefined,
    has: newestOfEach([...has, id]),
    writer,
    site: same ? same.site : siteForBoth(site, env.site),
    reader: env.site,
    dbVersion: device.dbVersion(),
    packed: await pack(texts),
    own: await ownIn(next, texts),
    behind: isNew
      ? {
          id: crypto.randomUUID(),
          own: await ownIn(held.texts, texts),
          isSetAside,
          from,
          isReplaced,
        }
      : undefined,
    savedAt: env.now(),
    copy: await copyDigest(held),
  }
  if (!same) {
    sent.signs = await device.sign()
    await env.notes.set(slot, { state, sending: sent })
    const { packed } = sent
    const saved = await save(env, slot, {
      id,
      has,
      texts,
      packed,
      site,
      replaces,
    })
    sent.file = saved.file
  }
  await note(env, slot, sent, { before: held.texts, drive: texts })
  if (!sent.behind) return same ? 'same' : 'sent'
  if (!(await device.takeIn(slot, held, next, sent.behind.id))) return 'waiting'
  await note(
    env,
    slot,
    {
      ...sent,
      behind: undefined,
      copy: await copyDigest(device.read(slot)),
    },
    { before: next, drive: texts }
  )
  return {
    from: hasNews(held.texts, next) ? from : '',
    isMuchGone: !!state && isMuchGone(held.texts, next),
    isReplaced,
  }
}

/**
 * Keeps `texts` to go back to, and what runs found for its teams (all of it, however long that takes:
 * it can go from here with them); once, also when the round breaks off after it and is done again
 */
async function setAside(
  env: Env,
  slot: Slot,
  versions: readonly Version[],
  { texts, site, replaces }: Pick<Outcome, 'texts' | 'site' | 'replaces'>
) {
  const packed = await pack(texts)
  const now = Math.max(env.now(), ...versions.map(({ at }) => at))
  const isKept = versions.some(
    (v) =>
      v.isAside &&
      v.slot === slot &&
      v.lastEdit === lastEditOf(texts) &&
      v.size === packed.byteLength &&
      now - v.at < SAME_ROUND
  )
  if (!isKept) await save(env, slot, { has: [], texts, packed, site, replaces })
  await sendRuns(
    env,
    slot,
    env.device.storedIn(slot),
    timed(env, Number.POSITIVE_INFINITY)
  )
}

/** Saves a version; without an `id`, one that is only kept to go back to */
async function save(
  { drive, device, deviceName, site: here, now }: Env,
  slot: Slot,
  {
    id,
    has,
    texts,
    packed,
    site,
    replaces,
  }: Pick<Outcome, 'texts' | 'has' | 'site' | 'replaces'> & {
    id?: string
    packed: ArrayBuffer
  }
) {
  const own = id ?? newVersionId(newWriter(), has, now())
  return drive.save(
    {
      id: own,
      slot,
      has: has.filter((other) => writerOf(other) !== writerOf(own)),
      ...aboutOf(texts),
      dbVersion: device.dbVersion(),
      site: siteForBoth(site, here),
      device: deviceName,
      isInUse: slot === device.activeSlot(),
      isAside: !id,
      replaces: replaces || undefined,
    },
    packed
  )
}

/**
 * Whether what this device has is still in Drive, though Drive does not list it (a file that this
 * device does not know the id of may not be in the list yet)
 */
async function isInDrive({ drive, now }: Env, { file, savedAt }: SlotState) {
  return file ? drive.has(file) : now() - savedAt <= LISTED_AFTER
}

/** Saves an earlier version as the latest one: every device takes it in with its next round */
export async function restore(
  { drive, device, deviceName, now }: Env,
  version: Version
) {
  const versions = await drive.versions()
  const texts = editedAt(await unpack(await drive.read(version)), now())
  const has = newestOfEach(headsOf(versions, version.slot).flatMap(allIn))
  const { file: _, at: __, size: ___, ...about } = version
  await drive.save(
    {
      ...about,
      id: newVersionId(newWriter(), has, now()),
      has,
      lastEdit: now(),
      device: deviceName,
      isInUse: version.slot === device.activeSlot(),
      isAside: false,
      replaces: 'most',
    },
    await pack(texts)
  )
}

const copyDigest = async ({ copy }: Held) =>
  copy === undefined ? undefined : digest(copy)
