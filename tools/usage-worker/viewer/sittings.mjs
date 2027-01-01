// The MCP server's sessions as sittings of somebody: a chat, or an evening with it. In older versions each
// command of an agent with a shell was a session of its own, 59 of them in one chat.

/** As the program (apps/mcp/src/sitting.ts): a command this much later begins another sitting (min) */
const GOES_ON = 30

const beganAt = ({ began, seen, day }) =>
  began ?? seen ?? Date.parse(day) / 60_000

function addedUp(a, b) {
  const all = { ...a }
  for (const [name, run] of Object.entries(b)) {
    const {
      started = 0,
      done = 0,
      stopped = 0,
      failed,
      seconds,
    } = a[name] ?? {}
    const whys = { ...failed }
    for (const [why, times] of Object.entries(run.failed ?? {}))
      whys[why] = (whys[why] ?? 0) + times
    all[name] = {
      started: started + run.started,
      done: done + (run.done ?? 0),
      stopped: stopped + (run.stopped ?? 0),
      failed: whys,
      seconds: [...(seconds ?? []), ...(run.seconds ?? [])],
    }
  }
  return all
}

/** An app that says its name in a way nobody knows it by */
const appOf = (name) =>
  name.startsWith('local-agent-mode') ? 'Claude Desktop' : name

/**
 * The sessions, those of older versions put together where the same app on the same system went on
 * within half an hour. Of these nobody told how often they were there: each counts as somebody's
 * first that day. `ids`: the sessions in it.
 */
export function sittingsOf(sessions) {
  const found = []
  const last = new Map()
  for (const session of sessions.toSorted((a, b) => beganAt(a) - beganAt(b))) {
    const own = {
      ...session,
      browser: appOf(session.browser),
      ids: [session.id],
    }
    if (session.device) {
      found.push(own)
      continue
    }
    const key = `${own.os} ${own.browser}`
    const before = last.get(key)
    const at = beganAt(session)
    if (before && at - before.until <= GOES_ON) {
      const { sitting } = before
      sitting.ids.push(session.id)
      sitting.runs = addedUp(sitting.runs, session.runs)
      sitting.seen = Math.max(sitting.seen ?? 0, session.seen ?? 0) || null
      sitting.version = session.version
      before.until = Math.max(before.until, session.seen ?? at)
      continue
    }
    const sitting = { ...own, firsts: ['day'] }
    found.push(sitting)
    last.set(key, { sitting, until: session.seen ?? at })
  }
  return found
}

export const callsOf = ({ runs }) =>
  Object.values(runs).reduce((sum, { started }) => sum + started, 0)
