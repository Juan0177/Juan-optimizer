// juanlab: downloads KQM's database for rotationLibrary.tool.test.ts; nothing is converted or run here
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const PAGE = 100
const PAUSE_MS = 1000

const out = process.argv[2]
if (!out) {
  console.error('usage: node tools/rotation-library/fetch.mjs <outDir>')
  process.exit(1)
}
await mkdir(out, { recursive: true })
let total = 0
for (let n = 0; ; n++) {
  const q = JSON.stringify({ query: {}, limit: PAGE, skip: n * PAGE })
  const response = await fetch(
    `https://db.kqm.gg/api/db?q=${encodeURIComponent(q)}`,
    { headers: { 'User-Agent': 'rotation-library' } }
  )
  if (!response.ok) throw new Error(`page ${n}: HTTP ${response.status}`)
  const text = await response.text()
  const data = JSON.parse(text).data
  // (only an empty list ends it: any other reply would cut the database short in silence)
  if (!Array.isArray(data)) throw new Error(`page ${n}: no data list`)
  if (!data.length) break
  await writeFile(join(out, `page-${n}.json`), text)
  total += data.length
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
}
console.log(`${total} entries in ${out}`)
