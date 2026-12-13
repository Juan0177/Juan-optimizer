import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ENGINE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const CHANGELOG_PATH = join(ENGINE_ROOT, 'CHANGELOG.md')
export const PENDING = 'pending'

const ENTRY =
  /^- (\d{4}-\d{2}-\d{2} \d{2}:\d{2} [+-]\d{2}:\d{2}) · ([0-9a-f]{8}|pending) · ([a-z][a-z0-9/-]*(?:, [a-z][a-z0-9/-]*)*): (\S.*)$/

export function git(...args) {
  return execFileSync('git', args, {
    cwd: ENGINE_ROOT,
    encoding: 'utf8',
  }).trimEnd()
}

export function readChangelog() {
  const lines = readFileSync(CHANGELOG_PATH, 'utf8').split('\n')
  const entries = []
  const malformed = []
  lines.forEach((line, index) => {
    if (!line.startsWith('- ')) return
    const match = ENTRY.exec(line)
    if (!match) {
      malformed.push({ index, line })
      return
    }
    const [, time, commit, scope, summary] = match
    entries.push({ index, time, commit, scope, summary })
  })
  return { lines, entries, malformed }
}

export function entryLine({ time, commit, scope, summary }) {
  return `- ${time} · ${commit} · ${scope}: ${summary}`
}

export function introducingCommit({ scope, summary }) {
  const found = git(
    'log',
    '-m',
    '--format=%h',
    '--abbrev=8',
    '--reverse',
    `-S· ${scope}: ${summary}`,
    '--',
    'CHANGELOG.md'
  )
  return found.split('\n')[0] || undefined
}

export function stamp({ all = false } = {}) {
  const { lines, entries } = readChangelog()
  let stamped = 0
  for (const entry of entries) {
    if (!all && entry.commit !== PENDING) continue
    const commit = introducingCommit(entry)
    if (!commit || commit === entry.commit) continue
    lines[entry.index] = entryLine({ ...entry, commit })
    stamped++
  }
  if (stamped) writeFileSync(CHANGELOG_PATH, lines.join('\n'))
  return stamped
}

function main() {
  const [command, flag] = process.argv.slice(2)
  if (command !== 'stamp') {
    process.stderr.write('usage: node tools/changelog.mjs stamp [--all]\n')
    process.exit(2)
  }
  const stamped = stamp({ all: flag === '--all' })
  process.stdout.write(`stamped ${stamped} line(s)\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
