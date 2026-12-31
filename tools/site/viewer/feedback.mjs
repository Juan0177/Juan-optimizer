// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The messages of the site's Feedback button and crash screen, read from Workers KV
// (tools/feedback-worker) with your own wrangler login. A message never changes, so each is read once
// and then kept on this machine with its page details and screenshots: all of it opens at once. What
// was done about each (new, seen, deferred, notbug, done) is only kept here. Of the sender's data
// nothing is kept: it is read when it is downloaded.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { pageName } from '../../../libs/gi/usage/src/pageName.ts'
import { readAgent } from '../../usage-worker/src/agent.ts'
import { reading } from '../../usage-worker/viewer/reading.mjs'
import { wrangler } from '../../usage-worker/viewer/wrangler.mjs'

const WORKER = join(import.meta.dirname, '..', '..', 'feedback-worker')
/** The most one bulk read takes */
const MAX_KEYS = 100
/** Screenshots in one: an answer has at most 25 MB, a screenshot up to 3 */
const MAX_PICTURES = 8
const PICTURE = /^data:(image\/\w+);base64,(.+)$/
export const STATUSES = ['new', 'seen', 'deferred', 'notbug', 'done']

/** Runs a wrangler KV command on the FEEDBACK binding: what it prints */
export const wranglerKv =
  (where) =>
  (...args) =>
    wrangler(WORKER, ['kv', ...args, '--binding', 'FEEDBACK', where])

const jsonIn = (text) => {
  const at = text.search(/[[{]/)
  return at < 0 ? undefined : JSON.parse(text.slice(at))
}
const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
const readText = (file) => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const inParts = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size)
  )

/** Everything of a message but its text: `<time>:<id>` is the same in all its keys */
const partsOf = ({ key, context, images = 0 }) => [
  ...(context ? [`ctx:${key.slice(3)}`] : []),
  ...Array.from({ length: images }, (_, n) => `img:${key.slice(3)}:${n}`),
]

/** A message as the page shows it */
function described(message) {
  const { key, page = '', browser = '' } = message
  const agent = readAgent(browser)
  return {
    ...message,
    id: key.split(':').at(-1),
    pageName: names.pages[pageName(page.split('?')[0])],
    site: (message.site ?? '').replace(/^www\./, ''),
    ...{ browser: agent.browser, system: agent.os, device: agent.device },
  }
}

/** `where`: wrangler's `--remote` or `--local` store; `home`: the folder it is all kept in */
export function createFeedback({
  where,
  home = join(homedir(), '.config', 'stellar-feedback'),
  kv = wranglerKv(where),
}) {
  const folder = join(home, where === '--local' ? 'feedback-local' : 'feedback')
  const messagesFile = join(folder, 'messages.json')
  const stateFile = join(home, 'state.json')
  const fileOf = (name) => join(folder, name.replace(/[^\w.-]/g, '_'))
  const write = (file, text) => {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, text, { mode: 0o600 })
  }
  const readState = () => parsed(readText(stateFile)) ?? {}

  let messages = parsed(readText(messagesFile)) ?? {}
  const isKnown = () =>
    reads.state().readAt > 0 || Object.keys(messages).length > 0
  /** Values on their way, by key */
  const coming = new Map()
  /** What the list shows of a message's page details */
  const abouts = new Map()

  async function bulk(command, keys, ...more) {
    const temp = mkdtempSync(join(tmpdir(), 'stellar-feedback-'))
    try {
      const file = join(temp, 'keys.json')
      writeFileSync(file, JSON.stringify(keys))
      return await kv('bulk', command, file, ...more)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
  /** Values by key, those that are there */
  async function readValues(keys) {
    const found = {}
    for (const part of inParts(keys, MAX_KEYS))
      for (const [key, value] of Object.entries(
        jsonIn(await bulk('get', part)) ?? {}
      ))
        if (value) found[key] = value?.value ?? value
    return found
  }

  /** Reads parts of messages and keeps them: a promise for each */
  function fetchParts(keys) {
    const all = readValues(keys)
    return keys.map((name) => {
      const value = all
        .then((found) => {
          const text = found[name]
          if (text === undefined) return undefined
          const value = typeof text === 'string' ? text : JSON.stringify(text)
          write(fileOf(name), value)
          return value
        })
        .finally(() => coming.delete(name))
      coming.set(name, value)
      return value
    })
  }
  const partOf = async (name) =>
    readText(fileOf(name)) ?? coming.get(name) ?? fetchParts([name])[0]

  /** All that opens with the messages, the newest first, while nobody waits for it */
  async function keepParts() {
    const missing = Object.values(messages)
      .sort((a, b) => (a.key < b.key ? 1 : -1))
      .flatMap(partsOf)
      .filter((name) => !coming.has(name) && !existsSync(fileOf(name)))
    const isDetails = (name) => name.startsWith('ctx:')
    for (const part of [
      ...inParts(missing.filter(isDetails), MAX_KEYS),
      ...inParts(
        missing.filter((name) => !isDetails(name)),
        MAX_PICTURES
      ),
    ])
      await Promise.all(fetchParts(part).map((value) => value.catch(() => {})))
  }

  const reads = reading(async () => {
    const keys = (jsonIn(await kv('key', 'list', '--prefix', 'fb:')) ?? []).map(
      ({ name }) => name
    )
    const found = await readValues(keys.filter((key) => !messages[key]))
    messages = Object.fromEntries(
      keys
        .map((key) => {
          const value = found[key]
          const message =
            messages[key] ?? (typeof value === 'string' ? parsed(value) : value)
          return [key, message?.message && { ...message, key }]
        })
        .filter(([, message]) => message)
    )
    write(messagesFile, JSON.stringify(messages))
    void keepParts()
  })

  /** The team a message is about, once its page details are here */
  function aboutOf({ key, context }) {
    if (!context) return undefined
    if (!abouts.has(key)) {
      const details = parsed(readText(fileOf(`ctx:${key.slice(3)}`)))
      if (!details) return undefined
      const { team, character } = details
      abouts.set(key, {
        team: team?.name,
        members: (team?.members ?? [character])
          .map((member) => member?.key)
          .filter(Boolean),
      })
    }
    return abouts.get(key)
  }

  const items = () => {
    const state = readState()
    return Object.values(messages)
      .sort((a, b) => (a.key < b.key ? 1 : -1))
      .map((message) => ({
        ...described(message),
        status: state[message.key]?.status ?? 'new',
        about: aboutOf(message),
      }))
  }

  return {
    /** `items`: none while they are not known (the first reading failed) */
    async list(wants) {
      await reads.ask(wants, isKnown())
      return {
        ...{ where, ...reads.state() },
        items: isKnown() ? items() : undefined,
      }
    },
    /** The page, the device, the team as it was set up, the last steps and errors */
    async details(key) {
      const message = messages[key]
      if (!message?.context) return undefined
      return parsed(await partOf(`ctx:${key.slice(3)}`))
    },
    async picture(key, n) {
      if (!(n < (messages[key]?.images ?? 0))) return undefined
      const [, type, base64] =
        (await partOf(`img:${key.slice(3)}:${n}`))?.match(PICTURE) ?? []
      return type && { type, bytes: Buffer.from(base64, 'base64') }
    },
    /** The sender's database, as the site's Settings → Import takes it */
    async data(key) {
      if (!messages[key]?.data) return undefined
      const out = await kv('key', 'get', `db:${key.slice(3)}`)
      const base64 = out.match(/[A-Za-z0-9+/]{64,}={0,2}/)?.[0]
      return base64 && gunzipSync(Buffer.from(base64, 'base64'))
    },
    mark(key, status) {
      if (!messages[key] || !STATUSES.includes(status))
        throw new Error('No such message or status')
      const state = readState()
      if (status === 'new') delete state[key]
      else state[key] = { status, at: new Date().toISOString() }
      write(stateFile, JSON.stringify(state, null, 1))
    },
    /** Removes a message and all that came with it, for good */
    async remove(key) {
      const message = messages[key]
      if (!message) throw new Error('No such message')
      const parts = partsOf(message)
      const data = message.data ? [`db:${key.slice(3)}`] : []
      await bulk('delete', [key, ...parts, ...data], '--force')
      delete messages[key]
      write(messagesFile, JSON.stringify(messages))
      for (const name of parts) rmSync(fileOf(name), { force: true })
      const state = readState()
      delete state[key]
      write(stateFile, JSON.stringify(state, null, 1))
    },
  }
}
