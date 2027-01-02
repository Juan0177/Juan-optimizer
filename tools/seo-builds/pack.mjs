#!/usr/bin/env node
/**
 * Packs what another computer needs to help with the numbers of the guides (run.mjs): a worker, and
 * the tools AI agents get, as they are built here. Nothing else has to be there but Node.
 *
 *   node tools/seo-builds/pack.mjs <folder>
 */
import { cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { AGENTS, scriptsOf } from './agent.mjs'

const [, , to] = process.argv
if (!to) throw new Error('A folder to pack it into, please')
const folder = resolve(to)
await build({
  entryPoints: [resolve(import.meta.dirname, 'worker.mjs')],
  outfile: resolve(folder, 'worker.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  // (some of what is in it still asks for Node's modules with `require`)
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
})
for (const scripts of [false, true].map(scriptsOf))
  if (existsSync(resolve(AGENTS, scripts)))
    cpSync(resolve(AGENTS, scripts), resolve(folder, 'agents', scripts), {
      recursive: true,
    })
