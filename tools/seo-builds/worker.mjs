#!/usr/bin/env node
/**
 * Does the jobs it reads from its input, one a line, and writes each answer as soon as it is there.
 * run.mjs starts it, on this computer or on others (pack.mjs).
 *
 *   node worker.mjs [--beta]
 */
import { createInterface } from 'node:readline'
import { startAgent } from './agent.mjs'
import { JOBS } from './jobs.mjs'

const { call, close } = await startAgent(process.argv.includes('--beta'))
const doing = new Set()
async function answer({ at, kind, ...job }) {
  const done = await JOBS[kind](call, job).then(
    (answer) => ({ answer }),
    ({ message }) => ({ error: message })
  )
  process.stdout.write(`${JSON.stringify({ at, ...done })}\n`)
}
for await (const line of createInterface({ input: process.stdin })) {
  const job = answer(JSON.parse(line)).finally(() => doing.delete(job))
  doing.add(job)
}
await Promise.all(doing)
await close()
process.exit()
