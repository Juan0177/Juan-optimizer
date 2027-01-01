import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import {
  ENGINE_ROOT,
  git,
  introducingCommits,
  PENDING,
  readChangelog,
} from './changelog.mjs'
import { KIT_INDEX_PATH, kitIndexSource } from './gen-kit-index.mjs'

const ALIAS_PREFIX = '@genshin-optimizer/engine/'
const MAX_LINES = 800
const TEST_FILE = /\.test\.tsx?$/
const SOURCE_FILE = /\.tsx?$/
const FORBIDDEN_LINES = [
  [/^\s*(\/\/|\/\*|\*)\s*[-=#*~_]{4,}/, 'section banner comment'],
  [/\b(TODO|FIXME|HACK|XXX)\b/, 'TODO-style note (open an issue instead)'],
]
const IMPORT_CLAUSE =
  /^[ \t]*(import|export)[ \t]+(type[ \t]+)?([\w*$, \t\r\n{}]*?)[ \t\r\n]*from[ \t]*['"]([^'"]+)['"]/gm
const SIDE_EFFECT_IMPORT = /^[ \t]*import[ \t]*['"]([^'"]+)['"]/gm
const DYNAMIC_IMPORT = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
const STACKED_DOC = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/[ \t]*\n[ \t]*\/\*\*/g

const toPosix = (path) => path.split(sep).join('/')
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

function walk(dir, keep, found = []) {
  if (!existsSync(dir)) return found
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, keep, found)
    else if (keep(path)) found.push(path)
  }
  return found
}

function findPackages() {
  const root = join(ENGINE_ROOT, 'packages')
  const allowedDeps = readJson(join(ENGINE_ROOT, 'tools/allowed-deps.json'))
  return walk(root, (path) => path.endsWith(`${sep}project.json`)).map(
    (projectFile) => {
      const dir = dirname(projectFile)
      const name = toPosix(relative(root, dir))
      return {
        name,
        dir,
        alias: allowedDeps[name]?.alias ?? `${ALIAS_PREFIX}${name}`,
        project: readJson(projectFile),
        files: walk(join(dir, 'src'), (path) => SOURCE_FILE.test(path)),
      }
    }
  )
}

function isTypeOnly(typeKeyword, clause) {
  if (typeKeyword) return true
  const braces = /\{([^}]*)\}/.exec(clause)
  if (!braces) return false
  const outside = clause.replace(braces[0], '').replace(/,/g, '').trim()
  if (outside) return false
  const names = braces[1]
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  return names.length > 0 && names.every((name) => name.startsWith('type '))
}

function importsOf(file) {
  const source = readFileSync(file, 'utf8')
  const found = []
  for (const match of source.matchAll(IMPORT_CLAUSE))
    found.push({
      specifier: match[4],
      typeOnly: isTypeOnly(match[2], match[3]),
    })
  for (const match of source.matchAll(SIDE_EFFECT_IMPORT))
    found.push({ specifier: match[1], typeOnly: false })
  for (const match of source.matchAll(DYNAMIC_IMPORT))
    found.push({ specifier: match[1], typeOnly: false, dynamic: true })
  return found
}

function resolveRelative(from, specifier) {
  const base = resolve(dirname(from), specifier)
  for (const candidate of [
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.js$/, '.d.ts'),
    base,
    `${base}.ts`,
    `${base}.d.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
  ])
    if (existsSync(candidate) && SOURCE_FILE.test(candidate)) return candidate
  return existsSync(base) ? base : undefined
}

function externalAllowed(specifier, allowed) {
  return allowed.some(
    (entry) => specifier === entry || specifier.startsWith(`${entry}/`)
  )
}

function checkDependencies(packages, errors) {
  const allowedDeps = readJson(join(ENGINE_ROOT, 'tools/allowed-deps.json'))
  const byAlias = new Map(packages.map((pkg) => [pkg.alias, pkg]))
  const graph = new Map()

  for (const pkg of packages) {
    const rules = allowedDeps[pkg.name]
    if (!rules) {
      errors.push(`${pkg.name}: missing from tools/allowed-deps.json`)
      continue
    }
    for (const dep of [...(rules.engine ?? []), ...(rules.testEngine ?? [])])
      if (!packages.some((other) => other.name === dep))
        errors.push(
          `${pkg.name}: allowed engine dependency ${dep} does not exist`
        )
    for (const file of pkg.files) {
      const isTest = TEST_FILE.test(file) || file.includes(`${sep}tests${sep}`)
      const external = [
        ...(rules.external ?? []),
        ...(isTest ? (rules.testExternal ?? []) : []),
      ]
      const engineDeps = [
        ...(rules.engine ?? []),
        ...(isTest ? (rules.testEngine ?? []) : []),
      ]
      const edges = []
      for (const { specifier, typeOnly } of importsOf(file)) {
        const where = toPosix(relative(ENGINE_ROOT, file))
        if (specifier.startsWith('.')) {
          const target = resolveRelative(file, specifier)
          if (!target) errors.push(`${where}: cannot resolve ${specifier}`)
          else if (!target.startsWith(`${pkg.dir}${sep}`))
            errors.push(`${where}: ${specifier} reaches into another package`)
          else if (!typeOnly && SOURCE_FILE.test(target)) edges.push(target)
          continue
        }
        const target = byAlias.get(specifier)
        if (target || specifier.startsWith(ALIAS_PREFIX)) {
          if (!target) errors.push(`${where}: unknown package ${specifier}`)
          else if (target === pkg)
            errors.push(`${where}: imports its own package by alias`)
          else if (!engineDeps.includes(target.name))
            errors.push(`${where}: ${pkg.name} may not import ${target.name}`)
          else if (!typeOnly) edges.push(join(target.dir, 'src', 'index.ts'))
          continue
        }
        if (!externalAllowed(specifier, external))
          errors.push(`${where}: ${pkg.name} may not import ${specifier}`)
      }
      graph.set(file, edges)
    }
  }

  checkPackageGraph(allowedDeps, errors)
  for (const cycle of findCycles(graph))
    errors.push(
      `import cycle: ${cycle.map((file) => toPosix(relative(ENGINE_ROOT, file))).join(' -> ')}`
    )
}

function checkPackageGraph(allowedDeps, errors) {
  const graph = new Map(
    Object.entries(allowedDeps).map(([name, rules]) => [
      name,
      rules.engine ?? [],
    ])
  )
  for (const cycle of findCycles(graph))
    errors.push(`allowed-deps.json has a package cycle: ${cycle.join(' -> ')}`)
}

function findCycles(graph) {
  const index = new Map()
  const low = new Map()
  const stack = []
  const onStack = new Set()
  const cycles = []
  let counter = 0

  const visit = (node) => {
    index.set(node, counter)
    low.set(node, counter)
    counter++
    stack.push(node)
    onStack.add(node)
    for (const next of graph.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next)
        low.set(node, Math.min(low.get(node), low.get(next)))
      } else if (onStack.has(next))
        low.set(node, Math.min(low.get(node), index.get(next)))
    }
    if (low.get(node) !== index.get(node)) return
    const component = []
    let member
    do {
      member = stack.pop()
      onStack.delete(member)
      component.push(member)
    } while (member !== node)
    const selfLoop = (graph.get(node) ?? []).includes(node)
    if (component.length > 1 || selfLoop) cycles.push(component.reverse())
  }

  for (const node of graph.keys()) if (!index.has(node)) visit(node)
  return cycles
}

function checkPackageLayout(packages, errors) {
  const paths =
    readJson(join(ENGINE_ROOT, 'tsconfig.base.json')).compilerOptions?.paths ??
    {}
  const siteConfig = resolve(ENGINE_ROOT, '..', 'tsconfig.base.json')
  const sitePaths = existsSync(siteConfig)
    ? readJson(siteConfig).compilerOptions?.paths
    : undefined
  for (const pkg of packages) {
    const expectedName = `engine-${pkg.name.replaceAll('/', '-')}`
    if (pkg.project.name !== expectedName)
      errors.push(`${pkg.name}: project.json name must be ${expectedName}`)
    const index = join(pkg.dir, 'src', 'index.ts')
    if (!existsSync(index)) errors.push(`${pkg.name}: missing src/index.ts`)
    const mapped = paths[pkg.alias]?.[0]
    if (!mapped || resolve(ENGINE_ROOT, mapped) !== index)
      errors.push(
        `${pkg.alias}: tsconfig paths must map it to ./${toPosix(relative(ENGINE_ROOT, index))}`
      )
    const siteMapped = sitePaths?.[pkg.alias]?.[0]
    if (
      sitePaths &&
      (!siteMapped || resolve(dirname(siteConfig), siteMapped) !== index)
    )
      errors.push(
        `${pkg.alias}: the site's tsconfig.base.json must map it to ./${toPosix(relative(dirname(siteConfig), index))}`
      )
  }
  for (const alias of Object.keys(paths))
    if (!packages.some((pkg) => pkg.alias === alias))
      errors.push(`tsconfig.base.json maps ${alias}, which is no package`)
}

function checkSources(packages, errors) {
  const baselinePath = join(ENGINE_ROOT, 'tools/file-size-baseline.json')
  const baseline = existsSync(baselinePath) ? readJson(baselinePath) : {}
  const seen = new Set()
  for (const pkg of packages)
    for (const file of pkg.files) {
      const where = toPosix(relative(ENGINE_ROOT, file))
      const lines = readFileSync(file, 'utf8').split('\n')
      if (file.endsWith('.tsx'))
        errors.push(`${where}: engine files are .ts (no JSX in the engine)`)
      lines.forEach((line, index) => {
        for (const [pattern, what] of FORBIDDEN_LINES)
          if (pattern.test(line)) errors.push(`${where}:${index + 1}: ${what}`)
      })
      const text = lines.join('\n')
      for (const match of text.matchAll(STACKED_DOC))
        errors.push(
          `${where}:${text.slice(0, match.index).split('\n').length}: a doc comment with no declaration (another doc follows it)`
        )
      if (TEST_FILE.test(file)) continue
      const limit = baseline[where]
      if (limit !== undefined) seen.add(where)
      if (lines.length <= MAX_LINES) {
        if (limit !== undefined)
          errors.push(
            `${where}: under ${MAX_LINES} lines, remove it from file-size-baseline.json`
          )
      } else if (limit === undefined)
        errors.push(`${where}: ${lines.length} lines (limit ${MAX_LINES})`)
      else if (lines.length > limit)
        errors.push(
          `${where}: grew to ${lines.length} lines (baseline ${limit})`
        )
      else if (lines.length < limit)
        errors.push(
          `${where}: shrank to ${lines.length} lines, lower its file-size-baseline.json entry`
        )
    }
  for (const where of Object.keys(baseline))
    if (!seen.has(where))
      errors.push(`file-size-baseline.json lists missing file ${where}`)
}

function changedFiles(range) {
  const output = range
    ? git('diff', '--name-only', range, '--', '.')
    : git('status', '--porcelain', '-z', '--untracked-files=all', '--', '.')
        .split('\0')
        .filter((entry) => /^.. /.test(entry))
        .map((entry) => entry.slice(3))
        .join('\n')
  return output
    .split('\n')
    .filter(Boolean)
    .map((path) =>
      toPosix(path.includes(' -> ') ? path.split(' -> ')[1] : path)
    )
}

function checkChangelog(errors, base) {
  const { entries, malformed } = readChangelog()
  for (const { index, line } of malformed)
    errors.push(`CHANGELOG.md:${index + 1}: malformed entry: ${line}`)
  for (let i = 1; i < entries.length; i++)
    if (entries[i].time > entries[i - 1].time)
      errors.push(
        `CHANGELOG.md:${entries[i].index + 1}: entries must be newest first`
      )

  const head = git('rev-parse', '--short=8', 'HEAD')
  const introducingCommit = introducingCommits()
  for (const entry of entries) {
    const where = `CHANGELOG.md:${entry.index + 1}`
    const commit = introducingCommit(entry)
    if (entry.commit === PENDING) {
      if (commit && commit !== head)
        errors.push(
          `${where}: still pending, run node tools/changelog.mjs stamp`
        )
    } else if (!commit)
      errors.push(
        `${where}: ${entry.commit} added a line that is not committed`
      )
    else if (commit !== entry.commit)
      errors.push(`${where}: commit ${entry.commit} should be ${commit}`)
  }

  const ranges = base ? [`${base}...HEAD`] : [undefined, 'HEAD~1..HEAD']
  for (const range of ranges) {
    let files
    try {
      files = changedFiles(range)
    } catch {
      continue
    }
    const changelog = files.some((path) => path.endsWith('CHANGELOG.md'))
    const others = files.filter((path) => !path.endsWith('CHANGELOG.md'))
    if (others.length && !changelog)
      errors.push(
        `${range ?? 'working tree'}: changes ${others.length} file(s) without a CHANGELOG.md line`
      )
  }
}

function checkGenerated(errors) {
  if (readFileSync(KIT_INDEX_PATH, 'utf8') !== kitIndexSource())
    errors.push(
      `${toPosix(relative(ENGINE_ROOT, KIT_INDEX_PATH))}: out of date, run node tools/gen-kit-index.mjs`
    )
}

function main() {
  const args = process.argv.slice(2)
  const baseIndex = args.indexOf('--base')
  const base = baseIndex >= 0 ? args[baseIndex + 1] : undefined
  const errors = []
  const packages = findPackages()
  checkPackageLayout(packages, errors)
  checkDependencies(packages, errors)
  checkSources(packages, errors)
  checkGenerated(errors)
  checkChangelog(errors, base)
  if (errors.length) {
    process.stderr.write(
      `${errors.join('\n')}\n\n${errors.length} problem(s)\n`
    )
    process.exit(1)
  }
  process.stdout.write(`engine check passed (${packages.length} packages)\n`)
}

main()
