import { currentRelease } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import { takeSignInAnswer } from './answer'
import { accessToken, finishSignIn, goToGoogle } from './auth'
import { forgetMark, thisDevice } from './device'
import { deviceName } from './deviceName'
import { type Account, Drive, DriveError } from './drive'
import { alone, Driver, isOpen } from './driver'
import { isFree, isRunElsewhere } from './inUse'
import { isPossible } from './possible'
import { getShown, show, showOff } from './shown'
import { thisSite } from './site'
import { kept } from './store'
import { type Choice, type Env, restore } from './sync'
import { newRunsMemory } from './syncRuns'
import {
  newestFirst,
  notesKey,
  SLOTS,
  type Slot,
  type Version,
  writerOf,
} from './versions'

/*
 * The connection with the player's Google Drive: made, ended, and what the player asks of it. Each
 * tab has its own rounds; a tab that connects or disconnects tells the others.
 */

interface Connection {
  env: Env
  drive: Drive
  driver: Driver
}
let connection: Connection | undefined
let channel: BroadcastChannel | undefined

/** What is kept would not open: tried again after this (ms), then after twice as long each time */
const AGAIN = 2000
const AGAIN_AT_MOST = 5 * 60_000
let again: ReturnType<typeof setTimeout> | undefined

/**
 * Goes on with the connection there is, or makes the one the player signed in for. Once per page,
 * whichever part of it asks first
 */
export async function begin() {
  if (channel || !isPossible()) return
  const answer = takeSignInAnswer()
  channel = new BroadcastChannel('stellar-drive')
  channel.onmessage = () => void resume()
  if (answer?.grant) await signedIn(answer.grant)
  else {
    await resume()
    if (answer?.problem) show({ signInProblem: answer.problem })
  }
}

async function resume(wait = AGAIN) {
  const read = Promise.all([kept.get('auth'), kept.get('account')])
  const found = await read.catch((e: unknown) => {
    if (wait === AGAIN) console.error(e)
  })
  if (!found) {
    // (nothing else would start the sync on this page)
    clearTimeout(again)
    again = setTimeout(resume, wait, Math.min(2 * wait, AGAIN_AT_MOST))
    return
  }
  const [auth, account] = found
  end()
  if (!account) showOff()
  else if (auth) run(account)
  else showOff({ account, problem: 'signin' })
}

async function signedIn(grant: string) {
  showOff({ isConnecting: true })
  try {
    const account = await finishSignIn(grant)
    countUse('drive-connected')
    // (the page goes on with it by itself from now on)
    await alone(true, () => thisDevice(() => false).sign())
    channel?.postMessage('connected')
    end()
    await run(account).ask()
    if (getShown().questions.length) show({ dialog: 'questions' })
  } catch (e) {
    const problem = e instanceof DriveError ? e.problem : 'other'
    if (problem === 'other') console.error(e)
    await resume()
    show({
      signInProblem:
        problem === 'offline' || problem === 'busy' ? 'offline' : 'failed',
    })
  }
}

function run(account: Account): Driver {
  showOff({ account })
  let isAsked = false
  const env: Env = {
    account: account.id,
    site: thisSite(currentRelease.version),
    deviceName: deviceName(navigator),
    drive: new Drive(accessToken),
    device: thisDevice(() => isFree(isAsked), isRunElsewhere),
    notes: {
      get: (slot) => kept.get(notesKey(slot)),
      set: (slot, notes) => kept.set(notesKey(slot), notes),
    },
    now: Date.now,
    recent: new Map(),
    asked: new Map(),
    runs: newRunsMemory(),
  }
  const driver = new Driver({
    env,
    onAsked: (next) => {
      isAsked = next
    },
    onSignedOut: () => void signedOut(),
  })
  // (another one for what the player looks at: what it lists, no round has seen yet)
  connection = { env, drive: new Drive(accessToken), driver }
  driver.start()
  return driver
}
function end() {
  clearTimeout(again)
  connection?.driver.stop()
  connection = undefined
}

/** Google no longer lets the site in (or another tab disconnected) */
async function signedOut() {
  if (await kept.get('auth')) await kept.remove('auth')
  await resume()
}

export async function connect() {
  countUse('drive-connect')
  show({ isConnecting: true, signInProblem: undefined })
  try {
    await goToGoogle()
    // (back by the browser's Back button: the page is as it was left)
    window.addEventListener('pageshow', () => show({ isConnecting: false }), {
      once: true,
    })
  } catch (e) {
    console.error(e)
    show({ isConnecting: false, signInProblem: 'failed' })
  }
}
/** Ends the sync on this device: the databases stay here and in Drive */
export async function disconnect() {
  countUse('drive-disconnect')
  await disconnected()
}
async function disconnected() {
  end()
  showOff()
  // (first: a round still under way in any tab can do nothing more in Drive)
  await kept.remove('auth', 'account')
  channel?.postMessage('disconnected')
  await alone(true, async () => {
    await kept.clear()
    await forgetMark()
  })
}

/** Deletes all that the site has in Drive, and ends the sync */
export async function deleteCopy() {
  const { drive } = connected()
  await alone(true, () => drive.clear())
  countUse('drive-delete')
  await disconnected()
}

/** The copy in Drive was deleted elsewhere: saves this device's databases there again */
export async function saveAgain() {
  const { env, driver } = connected()
  await alone(true, async () => {
    await kept.remove(...SLOTS.map(notesKey))
    env.recent.clear()
  })
  await driver.ask()
}

export const syncNow = () => connected().driver.ask()

/** Whether all of it is done (if not: once a round gets through) */
export async function choose(choices: ReadonlyMap<Slot, Choice>) {
  countUse('drive-answered')
  const results = await connected().driver.ask(choices)
  return [...choices.keys()].every((slot) => !isOpen(results?.get(slot)))
}

export interface EarlierVersion extends Version {
  /** Saved on this device */
  isOwn: boolean
}
export async function earlierVersions(): Promise<EarlierVersion[]> {
  const { drive, env } = connected()
  const all = (await drive.versions()).sort(newestFirst)
  const writers = new Map<Slot, string | undefined>()
  for (const { slot } of all)
    if (!writers.has(slot))
      writers.set(slot, (await env.notes.get(slot))?.state?.writer)
  return all.map((version) => ({
    ...version,
    isOwn: writerOf(version.id) === writers.get(version.slot),
  }))
}

/** Makes an earlier version the latest, on every device: what there is now becomes an earlier one */
export async function goBackTo(version: Version) {
  const { env, driver } = connected()
  const result = (await driver.ask())?.get(version.slot)
  if (!result || result === 'failed' || result === 'gone' || result === 'newer')
    throw new DriveError('other', `Could not sync first: ${result}`)
  await alone(true, () => restore(env, version))
  countUse('drive-back')
  // (it is no other device's change, and what was told of one before is over)
  await driver.ask(undefined, false)
  show({ news: undefined })
}

function connected(): Connection {
  if (!connection) throw new DriveError('signin', 'Not connected')
  return connection
}
