// What the pages show, read from the viewer's own addresses. Each answer is kept: a page opens with
// the last one at once and draws the next when it is here.
import { toast } from './parts.js'

/** The server itself reads Cloudflare at most every 15 min; what other tools marked shows sooner */
const AGAIN_MS = 60_000

const sources = new Map()
const readers = new Set()
/** Why the viewer itself does not answer */
let down

async function request(address, body) {
  const answer = await fetch(
    address,
    body && { method: 'POST', body: JSON.stringify(body) }
  )
  const found = await answer.json()
  if (!answer.ok) throw new Error(found.error)
  return found
}

/** One address and those who show it; `name`: what its answer has once it is known */
function sourceOf(path, name, query = {}) {
  const address = `${path}?${new URLSearchParams(query)}`
  if (sources.has(address)) return sources.get(address)
  const shown = new Set()
  const watching = new Set()
  let askedAt = 0
  const source = {
    last: undefined,
    /** How the last reading of it went */
    how: undefined,
    /** `draw` gets the last answer at once, then every new one; what it returns ends that */
    follow(draw) {
      shown.add(draw)
      if (source.last) draw(source.last)
      if (Date.now() - askedAt > AGAIN_MS / 4) source.read()
      return () => shown.delete(draw)
    },
    isFollowed: () => shown.size > 0,
    /** `draw` gets the answers others ask for: it never has anything read */
    watch: (draw) => watching.add(draw),
    async read(wants) {
      askedAt = Date.now()
      try {
        const { where, readAt, isReading, error, ...found } = await request(
          wants ? `${address}&wants=${wants}` : address
        )
        source.how = { where, readAt, isReading, error }
        down = undefined
        if (
          found[name] &&
          JSON.stringify(found) !== JSON.stringify(source.last)
        )
          source.show(found)
        told()
        if (isReading) return source.read('settled')
      } catch (e) {
        down =
          e instanceof TypeError
            ? 'The viewer does not answer. Start it again: node tools/site/feedback-viewer.mjs'
            : `The viewer failed: ${e.message}`
        told()
      }
    },
    show(found) {
      source.last = found
      for (const draw of [...shown, ...watching]) draw(found)
    },
  }
  sources.set(address, source)
  return source
}

export const feedback = sourceOf('/api/feedback', 'items')
export const errorsOf = ({ days, site }) =>
  sourceOf('/api/errors', 'errors', { days, site })
export const allErrors = errorsOf({ days: '90', site: 'all' })
export const usageOf = (choices) => sourceOf('/api/usage', 'numbers', choices)
/** (the pages show keys in place of names without it) */
export const game = request('/api/game').catch((e) => {
  console.error(e)
  return { characters: {}, weapons: {}, sets: {}, guides: {}, releases: [] }
})

const followed = () => [...sources.values()].filter((x) => x.isFollowed())
function told() {
  const answers = followed()
    .map(({ how }) => how)
    .filter(Boolean)
  const failed = answers.find((x) => x.error)
  const state = {
    error: down ?? (failed && `Nothing new could be read: ${failed.error}`),
    readAt: Math.min(...answers.map((x) => x.readAt).filter(Boolean)),
    isReading: answers.some((x) => x.isReading),
    isLocal: answers.some((x) => x.where === '--local'),
  }
  for (const tell of readers) tell(state)
}
/** Tells how the reading goes, for the bar on top */
export const onRead = (tell) => readers.add(tell)

export const refresh = () =>
  Promise.all(followed().map((source) => source.read('refresh')))
setInterval(() => {
  if (!document.hidden) for (const source of followed()) source.read()
}, AGAIN_MS)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) for (const source of followed()) source.read()
})

/** Sets what was done about a message or an error: shown at once, and back if it cannot be kept */
async function mark(lists, address, key, status) {
  const listOf = (source, name) => source.last?.[name]
  const set = (value) => {
    for (const [source, name] of lists)
      if (listOf(source, name))
        source.show({
          ...source.last,
          [name]: listOf(source, name).map((x) =>
            x.key === key ? { ...x, status: value } : x
          ),
        })
  }
  const before = lists
    .flatMap(([source, name]) => listOf(source, name) ?? [])
    .find((x) => x.key === key)?.status
  set(status)
  try {
    await request(address, { key, status })
  } catch (e) {
    set(before)
    toast(`Not kept: ${e.message}`)
  }
}
export const markMessage = (key, status) =>
  mark([[feedback, 'items']], '/api/feedback/state', key, status)
/** `source`: the errors in view, beside those the bar on top counts */
export const markError = (source, key, status) =>
  mark(
    [...new Set([source, allErrors])].map((its) => [its, 'errors']),
    '/api/errors/state',
    key,
    status
  )
export async function deleteMessage(key) {
  await request('/api/feedback/delete', { key })
  feedback.show({
    ...feedback.last,
    items: feedback.last.items.filter((x) => x.key !== key),
  })
}

const details = new Map()
/** A message's page details, asked for once */
export function detailsOf(key) {
  if (!details.has(key)) {
    const found = request(
      `/api/feedback/details?${new URLSearchParams({ key })}`
    )
      .then((answer) => answer.details)
      .catch((e) => {
        details.delete(key)
        throw e
      })
    details.set(key, found)
  }
  return details.get(key)
}
