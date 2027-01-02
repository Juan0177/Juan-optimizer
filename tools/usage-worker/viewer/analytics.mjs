// Workers Analytics Engine, where the connector and the guides are counted: it has a free allowance of
// its own, so no D1 row is read or written. Read with your own wrangler login, as all the viewer reads.
import { join } from 'node:path'
import { wrangler } from './wrangler.mjs'

const WORKER = join(import.meta.dirname, '..')
const API = 'https://api.cloudflare.com/client/v4/accounts'

/** What runs a SQL statement there: its rows, none of a dataset nothing was written to yet */
export function analyticsQuery() {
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
    if (answer.ok) return JSON.parse(text).data
    throw new Error(`Cloudflare: ${text.trim().split('\n')[0].slice(0, 200)}`)
  }
}

/** The start of a row's time in SQL, in seconds: '1' DAY or '5' MINUTE */
export const startOf = (every) =>
  `toUnixTimestamp(toStartOfInterval(timestamp, INTERVAL ${every}))`
