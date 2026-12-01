import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENGINE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ERROR = /^(.+?)\(\d+,\d+\): error TS\d+/

function typecheck(projectDir) {
  const configs = ['tsconfig.lib.json', 'tsconfig.spec.json'].filter((name) =>
    existsSync(join(projectDir, name))
  )
  const counts = new Map()
  const lines = new Map()
  let otherErrors = 0
  for (const config of configs) {
    const run = spawnSync(
      'tsc',
      ['--noEmit', '--pretty', 'false', '-p', config],
      {
        cwd: projectDir,
        encoding: 'utf8',
        shell: process.platform === 'win32',
      }
    )
    const output = `${run.stdout}${run.stderr}`.split('\n')
    if (run.status !== 0 && !output.some((line) => ERROR.test(line))) {
      process.stderr.write(output.join('\n'))
      process.exit(run.status ?? 1)
    }
    const perConfig = new Map()
    for (const line of output) {
      const match = ERROR.exec(line)
      if (!match) continue
      const file = resolve(projectDir, match[1])
      if (!file.startsWith(`${ENGINE_ROOT}${sep}`)) {
        otherErrors++
        continue
      }
      const where = relative(ENGINE_ROOT, file).split(sep).join('/')
      perConfig.set(where, (perConfig.get(where) ?? 0) + 1)
      if (!lines.has(where)) lines.set(where, new Set())
      lines.get(where).add(`${where}${line.slice(match[1].length)}`)
    }
    for (const [where, count] of perConfig)
      counts.set(where, Math.max(counts.get(where) ?? 0, count))
  }
  return { counts, lines, otherErrors }
}

const projectDir = resolve(process.argv[2] ?? '.')
const where = relative(ENGINE_ROOT, projectDir) || '.'
const { counts, lines, otherErrors } = typecheck(projectDir)
for (const file of counts.keys())
  for (const line of lines.get(file)) process.stderr.write(`${line}\n`)
if (otherErrors)
  process.stdout.write(
    `${where}: ${otherErrors} error(s) outside the engine (not counted)\n`
  )
const total = [...counts.values()].reduce((sum, n) => sum + n, 0)
if (total) {
  process.stderr.write(`${where}: ${total} type error(s) in the engine\n`)
  process.exit(1)
}
process.stdout.write(`${where}: no type errors in the engine\n`)
