#!/usr/bin/env node
/**
 * The folder uploaded to Cloudflare Pages (stellaroptimizer.com): the new build over the deployed
 * one. Pages serves only the files of the latest upload, so a tab or a crawler still on the
 * previous build would get 404s for its lazily loaded chunks. The content-hashed files (assets/)
 * of the last <keep> builds stay; everything else is the new build's.
 *
 *   node tools/site/keep-builds.mjs <dist> <site-dir> [keep=4]
 *
 * Each build's assets/ file list is kept in <site-dir>.builds/ (outside the uploaded folder).
 * Over Pages' file limit, it changes nothing and fails.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, resolve } from 'node:path'

/** Cloudflare Pages' limit on files in one deployment (free plan) */
const MAX_FILES = 20_000

const [distArg, siteArg, keepArg = '4'] = process.argv.slice(2)
if (!distArg || !siteArg || !(Number(keepArg) >= 1)) {
  console.error('usage: keep-builds.mjs <dist> <site-dir> [keep=4]')
  process.exit(2)
}
const dist = resolve(distArg)
const site = resolve(siteArg)
const keep = Number(keepArg)
const lists = `${site}.builds`

const filesOf = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => relative(dir, join(d.parentPath, d.name)))
    : []

const next = filesOf(dist)
const earlier = existsSync(lists)
  ? readdirSync(lists)
      .filter((f) => f.endsWith('.json'))
      .sort()
  : []
const keptLists = keep > 1 ? earlier.slice(-(keep - 1)) : []
const kept = new Set(
  keptLists.flatMap((f) => JSON.parse(readFileSync(join(lists, f), 'utf8')))
)
const wanted = new Set(next)
const deployed = filesOf(site)
const stays = (f) => wanted.has(f) || (f.startsWith('assets/') && kept.has(f))
const total = new Set([...next, ...deployed.filter(stays)]).size
if (total > MAX_FILES) {
  console.error(
    `keep-builds: ${total} files, over the ${MAX_FILES} Pages takes (keep fewer builds)`
  )
  process.exit(1)
}
const removed = deployed.filter((f) => !stays(f))
for (const f of removed) rmSync(join(site, f))
cpSync(dist, site, { recursive: true })
mkdirSync(lists, { recursive: true })
for (const f of earlier.filter((f) => !keptLists.includes(f)))
  rmSync(join(lists, f))
writeFileSync(
  join(lists, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`),
  JSON.stringify(next.filter((f) => f.startsWith('assets/')))
)
console.error(
  `keep-builds: ${next.length} files of the new build, ${total - next.length} kept from ${keptLists.length} earlier build(s), ${removed.length} removed: ${total} files`
)
