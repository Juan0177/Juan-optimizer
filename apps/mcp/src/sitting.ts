import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { SessionPost, ToolCount } from '@genshin-optimizer/gi/usage'
import { dayOf, firstsOf } from '@genshin-optimizer/gi/usage/firsts'
import { configFile } from './settings'

type Session = SessionPost['session']
/** A session as it was told of last */
export type Sitting = Pick<Session, 'id' | 'n' | 'firsts' | 'tools'>

/** What this computer notes for the counts, and never sends: when it was used last */
interface Notes {
  /** The day (UTC) */
  last?: string
  /** The commands of a session that may go on, and when the last one was (ms) */
  sitting?: Sitting & { at: number }
}

/** A tool used this long after the one before begins another session */
export const GOES_ON_MS = 30 * 60_000

/** As the Worker takes them */
export const MAX_SECONDS_LISTED = 20

const notesFile = () => configFile('used.json')

function readNotes(): Notes {
  try {
    return JSON.parse(readFileSync(notesFile(), 'utf8')) as Notes
  } catch {
    return {}
  }
}
function writeNotes(notes: Notes) {
  try {
    mkdirSync(dirname(notesFile()), { recursive: true })
    writeFileSync(notesFile(), JSON.stringify(notes))
  } catch {
    // (nothing may be written here: each session is then the first one)
  }
}

/** `isCommand`: one of an agent with a shell, whose session is all the commands it runs in a row */
export function beginSitting(id: string, isCommand: boolean): Sitting {
  const notes = readNotes()
  const { last, sitting } = notes
  if (isCommand && sitting && Date.now() - sitting.at < GOES_ON_MS) {
    const { at: _at, ...known } = sitting
    return known
  }
  const today = dayOf()
  writeNotes({ ...notes, last: today })
  return { id, n: 0, firsts: firstsOf(last, today), tools: {} }
}

/** Notes what was told of the commands so far, for the next one to go on from */
export const keepSitting = (sitting: Sitting) =>
  writeNotes({ last: dayOf(), sitting: { ...sitting, at: Date.now() } })

const plus = (a = 0, b = 0) => a + b || undefined

function addedUp(a: ToolCount, b: ToolCount): ToolCount {
  const whys = { ...a.failed, ...b.failed }
  const failed = Object.keys(whys).map((name) => {
    const why = name as keyof typeof whys
    return [why, plus(a.failed?.[why], b.failed?.[why])]
  })
  return {
    started: a.started + b.started,
    done: plus(a.done, b.done),
    stopped: plus(a.stopped, b.stopped),
    ...(failed.length && { failed: Object.fromEntries(failed) }),
    seconds: [...(a.seconds ?? []), ...(b.seconds ?? [])].slice(
      0,
      MAX_SECONDS_LISTED
    ),
  }
}

/** The tools used until then and since */
export function toolsWith(known: Session['tools'], more: Session['tools']) {
  const all = { ...known }
  for (const [name, count] of Object.entries(more)) {
    const tool = name as keyof typeof more
    const before = known[tool]
    all[tool] = before ? addedUp(before, count) : count
  }
  return all
}

/** What gVisor, a sandbox that AI chats run programs in, calls its kernel, whatever is below it */
const GVISOR = /^Linux version 4\.4\.0 /

/** A chat's sandbox, or another container: not a computer somebody uses */
export function isInSandbox(
  platform = process.platform,
  userId = process.getuid?.()
) {
  if (platform !== 'linux') return false
  if (existsSync('/.dockerenv') || existsSync('/run/.containerenv')) return true
  if (process.env['KUBERNETES_SERVICE_HOST']) return true
  let kernel = ''
  try {
    kernel = readFileSync('/proc/version', 'utf8')
  } catch {
    // (not told)
  }
  return GVISOR.test(kernel) || (userId === 0 && !/microsoft/i.test(kernel))
}
