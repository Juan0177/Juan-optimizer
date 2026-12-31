import { randomBytes } from 'node:crypto'
import { AgentError } from '@genshin-optimizer/gi/agent/catalog'
import type {
  FaultPost,
  SessionPost,
  ToolCount,
  ToolName,
} from '@genshin-optimizer/gi/usage'
import { readSettings } from './settings'
import { SITE_URL } from './site'

declare const __VERSION__: string

/** So long after a session's first call it is told of, then again while more come */
const FIRST_MS = 10_000
const EVERY_MS = 5 * 60_000
/** A program that ends waits no longer for the answer */
const PATIENCE_MS = 1500
/** As the Worker takes them */
const MAX_SECONDS_LISTED = 20
const MAX_PLACES = 8
const MAX_FAULTS = 10

const OFF = /^(0|false|off|no)$/i
const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
}

/** Whether tools used are counted: not where the player, or a tool that tests this, turned it off */
export function isCounting(env = process.env, settings = readSettings()) {
  const { DO_NOT_TRACK: asked, STELLAR_OPTIMIZER_USAGE: own = '', CI } = env
  const isAskedNotTo = !!asked && !OFF.test(asked)
  return !isAskedNotTo && !OFF.test(own) && !CI && settings.usage !== false
}

async function post(body: SessionPost) {
  await fetch(
    process.env['STELLAR_OPTIMIZER_USAGE_URL'] || `${SITE_URL}/api/usage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': `stellar-optimizer/${__VERSION__}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE_MS),
    }
  )
}

/** Where in the program an error was: files of it, without the folders they are in */
const placesOf = ({ stack = '' }: Error) =>
  [...stack.matchAll(/([\w.-]+\.m?js:\d+:\d+)\)?$/gm)]
    .map(([, place]) => place!)
    .slice(0, MAX_PLACES)

export interface Usage {
  /** A call of a tool begins; call what comes back when it is over, with the error if there was one */
  begin: (
    tool: ToolName,
    app?: string
  ) => (end?: { error?: unknown; isStopped?: boolean }) => void
  /** Tells what was not told yet */
  tell: () => Promise<void>
}

/** Counts how often each tool is used and how that ends: never with what, nor by whom */
export function createUsage({ isOn = isCounting(), send = post } = {}): Usage {
  const id = randomBytes(12).toString('hex')
  const tools: Partial<Record<ToolName, ToolCount>> = {}
  const faults = new Map<string, FaultPost>()
  let app: string | undefined
  let n = 0
  let isNews = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const tell = async () => {
    clearTimeout(timer)
    timer = undefined
    if (!isNews) return
    isNews = false
    await send({
      session: {
        ...{ id, n: ++n, version: __VERSION__, tools },
        ...(app && { app }),
        os: SYSTEMS[process.platform] ?? 'Other',
      },
      ...(faults.size && { faults: [...faults.values()] }),
    }).catch(() => {})
  }
  const failed = (tool: ToolName, error: unknown) => {
    if (error instanceof AgentError) return 'asked'
    if (!(error instanceof Error)) return 'other'
    const places = placesOf(error)
    const key = [tool, error.name, ...places].join()
    const fault = faults.get(key)
    if (fault) fault.times++
    else if (faults.size < MAX_FAULTS)
      faults.set(key, { tool, error: error.name, places, times: 1 })
    return 'other'
  }

  return {
    begin(tool, by) {
      if (!isOn) return () => {}
      app = by ?? app
      const count = (tools[tool] ??= { started: 0 })
      count.started++
      const began = Date.now()
      return ({ error, isStopped } = {}) => {
        isNews = true
        if (isStopped) count.stopped = (count.stopped ?? 0) + 1
        else if (error) {
          const why = failed(tool, error)
          count.failed = {
            ...count.failed,
            [why]: (count.failed?.[why] ?? 0) + 1,
          }
        } else {
          count.done = (count.done ?? 0) + 1
          count.seconds ??= []
          if (count.seconds.length < MAX_SECONDS_LISTED)
            count.seconds.push(Math.round((Date.now() - began) / 100) / 10)
        }
        // (a program that has nothing else to do may end meanwhile: it tells the rest then)
        timer ??= setTimeout(() => void tell(), n ? EVERY_MS : FIRST_MS).unref()
      }
    },
    tell,
  }
}
