// The connector (tools/mcp-worker) in ChatGPT, Claude and other chats: how often each of its tools
// answered, and where. Its Worker writes that to Workers Analytics Engine, which has a free allowance
// of its own: no D1 row is read or written.
import { join } from 'node:path'
import { wrangler } from './wrangler.mjs'

const WORKER = join(import.meta.dirname, '../../mcp-worker')
const API = 'https://api.cloudflare.com/client/v4/accounts'

export const TOOLS = {
  get_team_dps: "A team's DPS",
  get_character_build: "A character's build",
  get_gear_users: 'Who a weapon or set is for',
  get_dps_ranking: 'DPS ranking',
}

/** What is kept (three months), by the day, and the last two days by five minutes */
const rowsOf = (every, back) =>
  `SELECT toUnixTimestamp(toStartOfInterval(timestamp, INTERVAL ${every})) AS at, blob1 AS app, blob2 AS tool, blob3 AS ending, SUM(_sample_interval) AS times FROM stellar_mcp WHERE timestamp > NOW() - INTERVAL ${back} GROUP BY at, app, tool, ending FORMAT JSON`
const SQL = {
  days: rowsOf("'1' DAY", "'90' DAY"),
  minutes: rowsOf("'5' MINUTE", "'2' DAY"),
}

/** With your own wrangler login, as all the viewer reads */
export async function readChats(ask = wranglerAsk()) {
  const entries = Object.entries(SQL).map(async ([name, sql]) => [
    name,
    (await ask(sql)).map((row) => ({
      ...row,
      at: Number(row.at) * 1000,
      times: Number(row.times),
    })),
  ])
  return Object.fromEntries(await Promise.all(entries))
}

function wranglerAsk() {
  const signedIn = (async () => {
    const said = await wrangler(WORKER, ['auth', 'token', '--json'])
    const { token } = JSON.parse(said.slice(said.indexOf('{')))
    const headers = { Authorization: `Bearer ${token}` }
    const { result } = await (await fetch(API, { headers })).json()
    return { headers, url: `${API}/${result[0].id}/analytics_engine/sql` }
  })()
  return async (sql) => {
    const { headers, url } = await signedIn
    const answer = await fetch(url, { method: 'POST', headers, body: sql })
    const text = await answer.text()
    // (no rows before the first answer is counted)
    if (answer.ok) return JSON.parse(text).data
    throw new Error(`Cloudflare: ${text.trim().split('\n')[0].slice(0, 200)}`)
  }
}

const sum = (rows) => rows.reduce((all, { times }) => all + times, 0)
const ranked = (rows, key, labels = {}) =>
  [...Map.groupBy(rows, (row) => row[key])]
    .map(([name, its]) => ({ name: labels[name] ?? name, visits: sum(its) }))
    .sort((a, b) => b.visits - a.visits)

/** The answers in the last `days` (0: all that are kept) or `hours`, by the columns of their chart */
export function chatNumbers({ days: byDay, minutes }, { hours }, columns) {
  const step = columns[1] && columns[1].at - columns[0].at
  const isHours = !!hours
  const rows = isHours
    ? minutes.filter(({ at }) => at >= columns[0].at)
    : byDay.filter(
        ({ at }) => new Date(at).toISOString().slice(0, 10) >= columns[0].day
      )
  const timesIn = (column) =>
    sum(
      rows.filter(({ at }) =>
        isHours
          ? at >= column.at && at < column.at + step
          : new Date(at).toISOString().slice(0, 10) === column.day
      )
    )
  return {
    answers: sum(rows),
    failed: sum(rows.filter(({ ending }) => ending !== 'done')),
    broke: sum(rows.filter(({ ending }) => ending === 'broke')),
    apps: ranked(rows, 'app'),
    tools: ranked(rows, 'tool', TOOLS),
    days: columns.map((column) => ({ ...column, answers: timesIn(column) })),
  }
}
