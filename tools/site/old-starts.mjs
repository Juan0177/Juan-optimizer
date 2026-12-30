#!/usr/bin/env node
/**
 * A browser may bring back a tab with the page of a build whose scripts the site no longer has.
 * From v2.0.1 on such a page loads anew (`watchStart`); an earlier one stays on its loading screen.
 * A small script in the place of its first one loads it anew too, as the current build.
 *
 *   node tools/site/old-starts.mjs <site-dir> <beta|released>
 *
 * It runs after each cleanup of a site's old files, which takes these along. old-starts.json has the
 * names of the builds of December 2026 before v2.0.1: once such tabs are gone, this can go as well.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Once per tab, as `watchStart`: the app takes the mark away when it starts */
export const SCRIPT = `(async () => {
  try {
    if (sessionStorage.getItem('go-start-reload')) return
    sessionStorage.setItem('go-start-reload', '1')
  } catch {
    return
  }
  try {
    // the old page, which the service worker shows when the connection is slow
    for (const name of await caches.keys())
      await (await caches.open(name)).delete(location.href.split('#')[0], { ignoreVary: true })
  } catch {}
  location.reload()
})()
`

/** Writes it for all names the site has no script for; returns how many */
export function writeOldStarts(site, names) {
  const files = names
    .map((name) => join(site, 'assets', name))
    .filter((file) => !existsSync(file))
  for (const file of files) writeFileSync(file, SCRIPT)
  return files.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [site, build] = process.argv.slice(2)
  const names = JSON.parse(
    readFileSync(new URL('old-starts.json', import.meta.url), 'utf8')
  )[build]
  if (!site || !names) {
    console.error('usage: old-starts.mjs <site-dir> <beta|released>')
    process.exit(2)
  }
  console.error(`old-starts: ${writeOldStarts(site, names)} written`)
}
