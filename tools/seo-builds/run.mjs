/**
 * Hands jobs (jobs.mjs) to workers and keeps the answers: a run that was cut off goes on from there,
 * as long as it is the same agent and the same jobs.
 *
 * By itself one worker does them, on this computer. `--workers=<file>` has others, `[{ "run": ["ssh",
 * "host", "cd guides && node worker.mjs {args}"], "atOnce": 4, "times": 2 }]`: what starts one there
 * (pack.mjs makes what it needs), how many jobs it gets at once, and how many of them to start.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { agentScripts } from './agent.mjs'
import { isBeta, ROOT, readJson } from './files.mjs'

const TRIES = 3
const TOLD_EVERY = 30_000

const file = process.argv
  .find((arg) => arg.startsWith('--workers='))
  ?.split('=')[1]
const workers = (
  file
    ? readJson(resolve(file))
    : [{ run: [process.execPath, resolve(import.meta.dirname, 'worker.mjs')] }]
).flatMap(({ run, atOnce = 4, times = 1 }) =>
  Array(times).fill({
    atOnce,
    run: [...run, ...(run.length > 2 ? [] : ['{args}'])]
      .map((word) => word.replace('{args}', isBeta ? '--beta' : ''))
      .filter(Boolean),
  })
)

const scripts = agentScripts(isBeta)
const version = createHash('md5')
for (const [folder, files] of [
  [scripts, readdirSync(scripts).sort()],
  [import.meta.dirname, ['jobs.mjs', 'constellations.mjs']],
])
  for (const file of files)
    if (file.endsWith('.mjs'))
      version.update(readFileSync(resolve(folder, file)))
const FOLDER = resolve(ROOT, 'node_modules/.cache/seo-builds')
const KEPT = resolve(FOLDER, `${version.digest('hex')}.jsonl`)
mkdirSync(FOLDER, { recursive: true })
const kept = new Map(
  (existsSync(KEPT) ? readFileSync(KEPT, 'utf8').split('\n') : [])
    .filter(Boolean)
    .map((line) => {
      const { job, answer } = JSON.parse(line)
      return [job, answer]
    })
)

/** One worker with jobs from `queue` until there are none: those it did not answer go back to it */
function work({ run: [command, ...args], atOnce }, queue, onAnswer) {
  const worker = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] })
  const given = new Map()
  const give = () => {
    while (given.size < atOnce && queue.length) {
      const job = queue.shift()
      given.set(job.at, job)
      worker.stdin.write(`${JSON.stringify({ at: job.at, ...job.job })}\n`)
    }
    if (!given.size) worker.stdin.end()
  }
  let rest = ''
  let answered = 0
  worker.stdout.on('data', (text) => {
    const lines = (rest + text).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      const { at, ...done } = JSON.parse(line)
      const job = given.get(at)
      given.delete(at)
      answered++
      onAnswer(job, done)
    }
    give()
  })
  worker.stdin.on('error', () => {})
  give()
  return new Promise((done) => {
    worker.on('close', () => {
      queue.push(...given.values())
      done(answered)
    })
  })
}

/** The jobs' answers, in their order. Those that failed three times end it, once all others are done */
export async function runJobs(jobs, what = 'jobs') {
  const keys = jobs.map((job) => JSON.stringify(job))
  const queue = jobs.flatMap((job, at) =>
    kept.has(keys[at]) ? [] : [{ job, at, tries: 0 }]
  )
  const total = queue.length
  console.log(`${total} of ${jobs.length} ${what}`)
  const failed = []
  const began = Date.now()
  let done = 0
  const onAnswer = (job, { answer, error }) => {
    if (error && ++job.tries < TRIES) return queue.push(job)
    if (error) return failed.push(`${error} ${keys[job.at]}`)
    done++
    kept.set(keys[job.at], answer)
    appendFileSync(KEPT, `${JSON.stringify({ job: keys[job.at], answer })}\n`)
  }
  const tell = () => {
    const minutes = ((Date.now() - began) / done) * (total - done)
    console.log(
      `  ${done} of ${total}, about ${Math.ceil(minutes / 60_000)} min left`
    )
  }
  const telling = setInterval(tell, TOLD_EVERY)
  await Promise.all(
    workers.map(async (worker) => {
      // (jobs come back from a worker that ends before their answers)
      for (let idle = 0; done + failed.length < total && idle < TRIES; )
        if (!queue.length) await setTimeout(1000)
        else idle = (await work(worker, queue, onAnswer)) ? 0 : idle + 1
    })
  )
  clearInterval(telling)
  const open = [...failed, ...queue.map(({ at }) => `not done: ${keys[at]}`)]
  if (open.length)
    throw new Error(`${open.length} ${what} failed:\n${open.join('\n')}`)
  return keys.map((key) => kept.get(key))
}
