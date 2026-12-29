// Reads a place in a published script (`at Xe (app-core-Ab12Cd34.js:1:2345)`) back to the source: its
// file and line, what it is in, and the line's text. The source maps of each deploy are kept on this
// machine (tools/site/keep-source-maps.mjs); the text is that of the release's tag.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

export const MAPS = join(homedir(), '.cache', 'stellar-source-maps')
const ROOT = join(import.meta.dirname, '..', '..', '..')
/** Held in memory: a big script's map takes some 100 MB */
const MAX_MAPS = 4
const MAX_FILES = 300
/** Lines shown before and after the one of a place */
const AROUND = 3

const PLACE = /([\w.~-]+\.[cm]?js)(?:\?[^\s:)]*)?:(\d+):(\d+)/
/** A source's path in the repo, wherever the build was put */
const OURS = /(?:^|\/)((?:apps|libs|engine)\/.+)$/
/** What notes the errors: on top of the stack of one that was logged without its own */
const NOTING =
  /^(libs\/gi\/usage\/src\/problems|apps\/frontend\/src\/app\/feedbackLog)\.ts$/
const DECLARES =
  /^(?:export )?(?:default )?(?:async )?(?:function\*?|class|const|let|var) +([\w$]+)/

/** Remembers the last `max` things found */
function remembering(max, find) {
  const known = new Map()
  return (name) => {
    const found = known.get(name) ?? find(name)
    known.delete(name)
    if (found) known.set(name, found)
    if (known.size > max) known.delete(known.keys().next().value)
    return found
  }
}

/** `readMap`: a script's source map; `readFile`: a file of a release, as text */
export function stackReader({ readMap = keptMap, readFile = releasedFile }) {
  const mapOf = remembering(MAX_MAPS, (script) => {
    const map = readMap(script)
    return map && new SourceMap(map)
  })
  const linesOf = remembering(MAX_FILES, (name) => readFile(name)?.split('\n'))

  const placeOf = (raw, version) => {
    const [, script, line, column] = raw.match(PLACE) ?? []
    const { originalSource, originalLine } =
      (script && mapOf(script)?.findEntry(line - 1, column - 1)) || {}
    if (!originalSource) return { raw, script }
    const [, library] = originalSource.match(/.*node_modules\/(.+)/) ?? []
    const [, ours] = (!library && originalSource.match(OURS)) || []
    const file = ours ?? library ?? originalSource
    if (NOTING.test(file)) return undefined
    const lines = (ours && linesOf(`v${version}:${file}`)) || []
    return {
      ...{ raw, script, isOurs: !!ours, file, line: originalLine + 1 },
      within: lines
        .slice(0, originalLine + 1)
        .findLast((text) => DECLARES.test(text))
        ?.match(DECLARES)[1],
      code: lines[originalLine]?.trim(),
      ...(ours && {
        around: lines
          .map((text, i) => [i + 1, text])
          .slice(Math.max(0, originalLine - AROUND), originalLine + AROUND + 1),
      }),
    }
  }
  /** A stack's places, the innermost first */
  return (stack, version) =>
    stack
      .split('\n')
      .filter(Boolean)
      .map((line) => placeOf(line.trim(), version))
      .filter(Boolean)
}

function keptMap(script) {
  try {
    const file = join(MAPS, `${script}.map.gz`)
    return JSON.parse(gunzipSync(readFileSync(file)))
  } catch {
    return undefined
  }
}

function releasedFile(name) {
  try {
    return execFileSync('git', ['show', name], {
      ...{ cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return undefined
  }
}
