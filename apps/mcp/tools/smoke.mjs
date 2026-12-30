#!/usr/bin/env node
// Uses the built package as an agent's app does, before it is published:
//   nx build mcp && node apps/mcp/tools/smoke.mjs [command to start the server, default: the build]
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const built = resolve(
  import.meta.dirname,
  '../../../dist/apps/mcp/skills/stellar-optimizer/scripts/main.mjs'
)
const [command = process.execPath, ...args] = process.argv.slice(2)
const transport = new StdioClientTransport({
  command,
  args: process.argv.length > 2 ? args : [built],
  stderr: 'inherit',
})
const client = new Client({ name: 'smoke', version: '1' })

const since = performance.now()
const done = (what) =>
  console.log(`${((performance.now() - since) / 1000).toFixed(1)} s  ${what}`)

async function call(name, input) {
  const { isError, content, structuredContent } = await client.callTool(
    { name, arguments: input },
    { timeout: 120_000 }
  )
  assert(!isError, `${name}: ${content[0].text}`)
  return structuredContent
}

await client.connect(transport)
const { tools } = await client.listTools()
assert.deepEqual(tools.map(({ name }) => name).sort(), [
  'find_teams',
  'get_game_data',
  'get_guide',
  'list_inventory',
  'list_teams',
  'load_inventory',
  'open_team',
  'optimize_artifacts',
  'rank_builds',
  'search_game_data',
  'search_rotations',
  'simulate_team',
])
done(`${client.getServerVersion().version} answers, ${tools.length} tools`)

const members = ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling'].map(
  (character) => ({ character })
)
const national = await call('simulate_team', { members })
assert(national.dps > 60_000, `Raiden National does ${national.dps} DPS`)
done(`Raiden National: ${national.dps} DPS`)

const [again, homa, ranking] = await Promise.all([
  call('simulate_team', national.team),
  call('get_game_data', { name: 'Staff of Homa' }),
  call('rank_builds', { ...national.team, rankFor: 'Raiden', top: 3 }),
])
assert.equal(again.dps, national.dps, 'the same team does the same DPS')
assert.match(JSON.stringify(homa), /HP increased by 20%/)
assert.equal(ranking.weapons.length, 3)
done('played again, looked up and ranked side by side')

const found = await call('search_rotations', { members, seconds: 10 })
assert(found.dps >= national.dps, `${found.dps} DPS is worse than the start`)
// (alone it would come to a tenth of that: it has threads of its own)
assert(found.rotationsTried > 300, `only ${found.rotationsTried} were tried`)
const { dps: foundAgain } = await call('simulate_team', found.team)
assert.equal(foundAgain, found.dps, 'the rotation found does what was said')
done(`${found.rotationsTried} rotations tried, the best: ${found.dps} DPS`)

const { link } = await call('open_team', {
  team: national.name,
  onlyLink: true,
})
assert.match(link, /^https:\/\/stellaroptimizer\.com\/#?\/?teams\/import/)
await client.close()
done('all is well')
