#!/usr/bin/env node
// The errors the published sites sent by themselves (tools/usage-worker), read with your own wrangler
// login, with where in the source they are. As a page: `node tools/site/feedback-viewer.mjs`, Errors.
//
//   node tools/site/errors.mjs                 the open ones of the last 30 days, most visits first
//   node tools/site/errors.mjs --days 2        of the last 2 days (at most 90)
//   node tools/site/errors.mjs --site beta     of one site: released, beta or local
//   node tools/site/errors.mjs --all           also the ones marked fixed or ignored
//   node tools/site/errors.mjs --fixed <key>   mark one fixed: it is back when a later version has it
//   node tools/site/errors.mjs --ignore <key>  or never to be listed again, or --reopen <key>
//   node tools/site/errors.mjs --local         the local `wrangler dev` store instead
import { parseArgs } from 'node:util'
import { errorText } from '../usage-worker/viewer/pages/errorText.js'
import { createReports } from '../usage-worker/viewer/reports.mjs'

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '30' },
    site: { type: 'string', default: 'all' },
    all: { type: 'boolean' },
    local: { type: 'boolean' },
    fixed: { type: 'string' },
    ignore: { type: 'string' },
    reopen: { type: 'string' },
  },
})
const reports = createReports(values.local ? '--local' : '--remote')

const marks = { fixed: 'done', ignore: 'ignored', reopen: 'new' }
const [mark] = Object.keys(marks).filter((name) => values[name])
if (mark) {
  await reports.mark(values[mark], marks[mark])
  console.log(`${mark}: ${values[mark]}`)
  process.exit(0)
}

const { error, errors } = await reports.errors({
  days: Number(values.days),
  site: values.site,
})
if (error) {
  console.error(`Could not read the errors: ${error}`)
  process.exit(1)
}
const isOpen = ({ status }) => !['done', 'ignored'].includes(status)
const listed = errors
  .filter((x) => values.all || isOpen(x))
  .sort((a, b) => b.visits - a.visits)
for (const x of listed)
  console.log(
    `\n${errorText(x)}\n  (${x.key}, ${x.status === 'back' ? 'marked fixed, but came back' : x.status})`
  )
console.log(`\n${listed.length} error(s)`)
