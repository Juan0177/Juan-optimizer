#!/usr/bin/env node
// The errors the published sites sent by themselves (tools/usage-worker), read with your own wrangler
// login, with where in the source they are. As a page: `node tools/site/feedback-viewer.mjs`, Errors.
//
//   node tools/site/errors.mjs                 the open ones of the last 30 days, most visits first
//   node tools/site/errors.mjs --days 2        of the last 2 days (at most 90)
//   node tools/site/errors.mjs --site beta     of one site: released, beta or local
//   node tools/site/errors.mjs --all           also the closed ones
//   node tools/site/errors.mjs --fixed <key>   mark one fixed: it is back when a later version has it
//                              --unexplained   or that no cause was found: back in the same way
//                              --notbug, --cantfix   or close it for good; --reopen opens it again
//   node tools/site/errors.mjs --local         the local `wrangler dev` store instead
import { parseArgs } from 'node:util'
import { createReports } from '../usage-worker/viewer/reports.mjs'
import { isOpenError } from './viewer/pages/errorStates.js'
import { errorText } from './viewer/pages/errorText.js'

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '30' },
    site: { type: 'string', default: 'all' },
    all: { type: 'boolean' },
    local: { type: 'boolean' },
    fixed: { type: 'string' },
    unexplained: { type: 'string' },
    notbug: { type: 'string' },
    cantfix: { type: 'string' },
    reopen: { type: 'string' },
  },
})
const reports = createReports(values.local ? '--local' : '--remote')

const marks = {
  ...{ fixed: 'done', unexplained: 'unexplained', notbug: 'notbug' },
  ...{ cantfix: 'cantfix', reopen: 'new' },
}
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
const listed = errors
  .filter((x) => values.all || isOpenError(x))
  .sort((a, b) => b.visits - a.visits)
for (const x of listed)
  console.log(
    `\n${errorText(x)}\n  (${x.key}, ${x.status === 'back' ? 'closed, but came back' : x.status})`
  )
console.log(`\n${listed.length} error(s)`)
