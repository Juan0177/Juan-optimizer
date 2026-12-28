#!/usr/bin/env node
/**
 * Moves a build's source maps (GO_SOURCEMAPS=1) out of it, before it is published, to where the Errors
 * page (feedback-viewer.mjs) and errors.mjs look for them: ~/.cache/stellar-source-maps, by the
 * script's name. A script's name has its content's hash, so one that did not change is kept once. The
 * sources' text is left out: it is in git, at the release's tag.
 *
 *   node tools/site/keep-source-maps.mjs <dist>
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { MAPS } from '../usage-worker/viewer/stacks.mjs'

/** The maps of builds this long ago go, and before that the oldest over this size */
const MAX_DAYS = 90
const MAX_BYTES = 2e9

const [distArg] = process.argv.slice(2)
if (!distArg) {
  console.error('usage: keep-source-maps.mjs <dist>')
  process.exit(2)
}
const dist = resolve(distArg)
const maps = readdirSync(dist, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.map'))
  .map((file) => join(dist, file))

mkdirSync(MAPS, { recursive: true })
const now = new Date()
let added = 0
for (const map of maps) {
  const kept = join(MAPS, `${basename(map)}.gz`)
  if (existsSync(kept)) utimesSync(kept, now, now)
  else {
    const { sourcesContent: _, ...rest } = JSON.parse(readFileSync(map, 'utf8'))
    writeFileSync(kept, gzipSync(JSON.stringify(rest)))
    added++
  }
  rmSync(map)
}

let bytes = 0
const kept = readdirSync(MAPS)
  .map((name) => ({ name, ...sizeAndAge(join(MAPS, name)) }))
  .sort((a, b) => a.days - b.days)
for (const { name, size, days } of kept) {
  bytes += size
  if (days <= MAX_DAYS && bytes <= MAX_BYTES) continue
  bytes -= size
  rmSync(join(MAPS, name))
}
console.log(
  `keep-source-maps: ${maps.length} maps, ${added} new; ${Math.round(bytes / 1e6)} MB kept in ${MAPS}`
)

function sizeAndAge(file) {
  const { size, mtimeMs } = statSync(file)
  return { size, days: (now - mtimeMs) / 86_400_000 }
}
