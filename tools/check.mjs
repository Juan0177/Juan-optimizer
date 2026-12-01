// The site's structure rules (docs/ARCHITECTURE.md); the engine's are engine/tools/check.mjs.
//   node tools/check.mjs                  check
//   node tools/check.mjs --init-baseline  write the file-size baseline (only if it doesn't exist)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(import.meta.url), '..', '..')
const MAP = join(ROOT, 'docs/ARCHITECTURE.md')
const BASELINE = join(ROOT, 'tools/file-size-baseline.json')
const MAX_LINES = 800
const SOURCE = /\.tsx?$/
const TEST = /\.test\.tsx?$|\/tests\//
const IMPORT = /(?:from|import\()\s*['"](@genshin-optimizer\/[^'"]+)['"]/g

const posix = (path) => path.split(sep).join('/')
const dirs = (path) =>
  existsSync(join(ROOT, path))
    ? readdirSync(join(ROOT, path), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => `${path}/${e.name}`)
    : []
function sources(dir, found = []) {
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (e.name === 'node_modules') continue
    const path = `${dir}/${e.name}`
    if (e.isDirectory()) sources(path, found)
    else if (SOURCE.test(e.name)) found.push(path)
  }
  return found
}

/** Every app, library and tool folder is in the map */
function checkMap(errors) {
  const map = readFileSync(MAP, 'utf8')
  const folders = [
    ...dirs('apps'),
    ...dirs('libs/common'),
    ...dirs('libs/gi'),
    ...dirs('tools'),
    ...dirs('plugin'),
    'engine',
    'docs',
    'types',
  ]
  for (const folder of folders)
    if (!map.includes(`\`${folder}\``))
      errors.push(`docs/ARCHITECTURE.md: ${folder} is not in the map`)
}

/** Nothing but the app imports a page; generic code imports no game library */
function checkLayers(errors, files) {
  for (const file of files) {
    if (!file.startsWith('libs/')) continue
    const own = file.split('/').slice(1, 3).join('/')
    const text = readFileSync(join(ROOT, file), 'utf8')
    for (const [, spec] of text.matchAll(IMPORT)) {
      const target = spec.replace('@genshin-optimizer/', '')
      if (target.startsWith('gi/page-') && !target.startsWith(own))
        errors.push(
          `${file}: imports the page ${target} (only the app loads pages)`
        )
      if (own.startsWith('common/') && target.startsWith('gi/'))
        errors.push(`${file}: generic code imports ${target}`)
    }
  }
}

/** Files under 800 lines; the older ones over it may only shrink */
function checkSizes(errors, files) {
  const over = Object.fromEntries(
    files
      .filter((file) => !TEST.test(file))
      .map((file) => [
        file,
        readFileSync(join(ROOT, file), 'utf8').split('\n').length,
      ])
      .filter(([, lines]) => lines > MAX_LINES)
  )
  if (process.argv.includes('--init-baseline')) {
    if (existsSync(BASELINE))
      throw new Error('tools/file-size-baseline.json exists')
    writeFileSync(BASELINE, `${JSON.stringify(over, null, 2)}\n`)
    return
  }
  const baseline = existsSync(BASELINE)
    ? JSON.parse(readFileSync(BASELINE, 'utf8'))
    : {}
  for (const [file, lines] of Object.entries(over)) {
    const limit = baseline[file]
    if (limit === undefined)
      errors.push(`${file}: ${lines} lines (limit ${MAX_LINES})`)
    else if (lines > limit)
      errors.push(`${file}: grew to ${lines} lines (baseline ${limit})`)
    else if (lines < limit)
      errors.push(`${file}: shrank to ${lines} lines, lower its baseline entry`)
  }
  for (const [file] of Object.entries(baseline))
    if (!(file in over))
      errors.push(
        existsSync(join(ROOT, file))
          ? `${file}: under ${MAX_LINES} lines, remove it from the baseline`
          : `tools/file-size-baseline.json lists missing file ${file}`
      )
}

const errors = []
const files = [...sources('apps'), ...sources('libs')].map((f) =>
  posix(relative(ROOT, join(ROOT, f)))
)
checkMap(errors)
checkLayers(errors, files)
checkSizes(errors, files)
if (errors.length) {
  process.stderr.write(`${errors.join('\n')}\n\n${errors.length} problem(s)\n`)
  process.exit(1)
}
process.stdout.write(`site check passed (${files.length} files)\n`)
