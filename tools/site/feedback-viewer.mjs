#!/usr/bin/env node
// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The owner's page for what the published sites send: the feedback (the stellar-feedback Worker's
// Workers KV), the usage counts and the errors (the stellar-usage Worker's D1, tools/usage-worker),
// with an overview of all three. Read with your own wrangler login, shown on this machine only.
//
//   node tools/site/feedback-viewer.mjs            http://127.0.0.1:4320
//   PORT=5000 node tools/site/feedback-viewer.mjs
//   node tools/site/feedback-viewer.mjs --local    the local `wrangler dev` stores instead
//
// Cloudflare is read only while a page is open, at most every 15 minutes (and on the Refresh
// button): Workers KV's free tier allows 1,000 key lists a day. What was read is kept in
// ~/.config/stellar-feedback, and so is what was done about each message and error. Delete removes a
// message, its screenshots, its page details and the sender's data for good, on Cloudflare too.
// The pages are plain modules in viewer/pages: a change shows on the next reload.
//
// A script asks the same as the pages: GET /api/feedback, /api/feedback/details?key=…,
// /picture?key=…&n=0, /data?key=…, /api/errors?days=30&site=all, and marks with
// POST /api/feedback/state {"key", "status": new | seen | deferred | notbug | done} and
// POST /api/errors/state {"key", "status": new | seen | done | notbug | cantfix | unexplained}.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, extname, join } from 'node:path'
import { createReports } from '../usage-worker/viewer/reports.mjs'
import { createFeedback } from './viewer/feedback.mjs'
import { artOf, gameFacts } from './viewer/game.mjs'
import { CLOSED } from './viewer/pages/errorStates.js'

const PAGES = join(import.meta.dirname, 'viewer', 'pages')
const PUBLIC = join(import.meta.dirname, '../../apps/frontend/public')
const PORT = Number(process.env.PORT ?? 4320)
const WHERE = process.argv.includes('--local') ? '--local' : '--remote'
const HERE = /^(127\.0\.0\.1|localhost)(:\d+)?$/
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
}
const ERROR_STATUSES = ['new', 'seen', ...Object.keys(CLOSED)]

const feedback = createFeedback({ where: WHERE })
const reports = createReports(WHERE)

const file = (folder, name) => {
  try {
    return {
      type: TYPES[extname(name)],
      bytes: readFileSync(join(folder, name)),
    }
  } catch {
    return undefined
  }
}
const asked = ({ wants, days, hours, ...choices }) => [
  { ...choices, days: Number(days), ...(hours && { hours: Number(hours) }) },
  wants,
]

/** What each address answers: an object (as JSON), or a file's `type` and `bytes` */
const GET = {
  '/api/feedback': ({ wants }) => feedback.list(wants),
  '/api/feedback/details': async ({ key }) => ({
    details: (await feedback.details(key)) ?? null,
  }),
  '/api/usage': (query) => reports.usage(...asked(query)),
  '/api/errors': (query) => reports.errors(...asked(query)),
  '/api/game': gameFacts,
  '/picture': async ({ key, n }) => {
    const picture = await feedback.picture(key, Number(n))
    return picture && { ...picture, isLasting: true }
  },
  '/art': ({ kind, key }) => {
    const bytes = artOf(kind, key)
    return bytes && { type: 'image/png', bytes, isLasting: true }
  },
  '/data': async ({ key = '' }) => {
    const bytes = await feedback.data(key)
    const name = `stellar-feedback-${key.slice(3, 22).replace(/[:T]/g, '-')}-${key.slice(-8)}.json`
    return bytes && { type: 'application/json', bytes, name }
  },
}
const POST = {
  '/api/feedback/state': ({ key, status }) => feedback.mark(key, status),
  '/api/feedback/delete': ({ key }) => feedback.remove(key),
  '/api/errors/state': ({ key, status }) => {
    if (!/^\w+$/.test(key) || !ERROR_STATUSES.includes(status))
      throw new Error('No such error or status')
    return reports.mark(key, status)
  },
}
/** The pages are one: which one it is, the page's own script finds out */
const ADDRESSES = ['/', '/feedback', '/errors', '/usage']

const bodyOf = async (req) => {
  let text = ''
  for await (const chunk of req) text += chunk
  return JSON.parse(text || '{}')
}
async function answer(req, { pathname, searchParams }) {
  if (req.method === 'POST') {
    if (!(pathname in POST)) return undefined
    await POST[pathname](await bodyOf(req))
    return { ok: true }
  }
  if (pathname in GET) return GET[pathname](Object.fromEntries(searchParams))
  if (ADDRESSES.includes(pathname)) return file(PAGES, 'index.html')
  const name = basename(pathname)
  return file(PAGES, name) ?? (extname(name) === '.svg' && file(PUBLIC, name))
}

function send(res, status, found) {
  const { type = 'application/json', bytes, name, isLasting } = found
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': isLasting ? 'private, max-age=86400' : 'no-store',
    // (a message or an error is anyone's to write: no script but the pages' own may run)
    'Content-Security-Policy': "default-src 'self'",
    'X-Content-Type-Options': 'nosniff',
    ...(name && { 'Content-Disposition': `attachment; filename="${name}"` }),
  })
  res.end(bytes ?? JSON.stringify(found))
}

createServer(async (req, res) => {
  const { host = '', origin } = req.headers
  // (this machine only: a page elsewhere can neither read it nor change anything)
  if (
    !HERE.test(host) ||
    (origin && !HERE.test(origin.replace(/^http:\/\//, '')))
  )
    return send(res, 403, { error: 'Not from here' })
  try {
    const found = await answer(req, new URL(req.url, `http://${host}`))
    send(res, found ? 200 : 404, found || { error: 'Not found' })
  } catch (e) {
    send(res, 500, { error: String(e?.message ?? e).split('\n')[0] })
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(
    `Feedback, usage and errors: http://127.0.0.1:${PORT}  (${WHERE === '--local' ? 'local stores' : 'Cloudflare'})`
  )
  void feedback.list()
  void reports.read()
})
