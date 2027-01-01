#!/usr/bin/env node
// Uses the built package as an agent's app does, before it is published:
//   nx build mcp && node apps/mcp/tools/smoke.mjs [command to start the server, default: the build]
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const built = resolve(
  import.meta.dirname,
  '../../../dist/apps/mcp/skills/stellar-optimizer/scripts/main.mjs'
)
const [command = process.execPath, ...args] = process.argv.slice(2)
async function connected(options) {
  const client = new Client(
    { name: 'smoke', title: 'Smoke Test', version: '1' },
    options
  )
  await client.connect(
    new StdioClientTransport({
      command,
      args: process.argv.length > 2 ? args : [built],
      env: { ...process.env, STELLAR_OPTIMIZER_USAGE: 'off' },
      stderr: 'inherit',
    })
  )
  return client
}

const since = performance.now()
const done = (what) =>
  console.log(`${((performance.now() - since) / 1000).toFixed(1)} s  ${what}`)

async function call(name, input, by = client) {
  const { isError, content, structuredContent } = await by.callTool(
    { name, arguments: input },
    { timeout: 120_000 }
  )
  assert(!isError, `${name}: ${content[0].text}`)
  return structuredContent
}

const client = await connected()
const { tools } = await client.listTools()
assert.deepEqual(tools.map(({ name }) => name).sort(), [
  'compare_bursts',
  'compare_teammates',
  'energy_recharge',
  'export_gcsim',
  'find_teams',
  'get_game_data',
  'get_guide',
  'import_gcsim',
  'list_attacks',
  'list_inventory',
  'list_teams',
  'load_inventory',
  'open_team',
  'optimize_artifacts',
  'rank_builds',
  'rank_upgrades',
  'search_game_data',
  'search_rotations',
  'share_picture',
  'simulate_team',
  'stat_sensitivity',
])
done(`${client.getServerVersion().version} answers, ${tools.length} tools`)

const members = ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling'].map(
  (character) => ({ character })
)
const national = await call('simulate_team', { members })
assert(national.dps > 60_000, `Raiden National does ${national.dps} DPS`)
done(`Raiden National: ${national.dps} DPS`)

const [again, homa, energy, ranking] = await Promise.all([
  call('simulate_team', national.team),
  call('get_game_data', { name: 'Staff of Homa' }),
  call('energy_recharge', national.team),
  call('rank_builds', { ...national.team, rankFor: 'Raiden', top: 3 }),
])
assert.equal(again.dps, national.dps, 'the same team does the same DPS')
assert.match(JSON.stringify(homa), /HP increased by 20%/)
assert.equal(ranking.weapons.length, 3)
national.members.forEach(({ character, energyRecharge }, i) => {
  const { needs } = energy.members[i]
  // (a Favonius weapon's holder is taken to CRIT half of the time, whatever they wear)
  assert(
    Math.abs(needs / energyRecharge.needs - 1) < 0.1,
    `${character} needs ${energyRecharge.needs}% ER, or ${needs}%?`
  )
})
done('played again, looked up and ranked side by side')

const [attacks, more, { config }] = await Promise.all([
  call('list_attacks', { team: national.name }),
  call('stat_sensitivity', { team: national.name, who: ['Xiangling'] }),
  call('export_gcsim', { team: national.name }),
])
const dealt = attacks.attacks.reduce((sum, one) => sum + one.sharePercent, 0)
assert(Math.abs(dealt - 100) < 1, `the attacks make up ${dealt}% of the damage`)
assert(more.members[0].substats[0].gainPercent > 0)
const back = await call('import_gcsim', { config })
assert(
  Math.abs(back.dps / national.dps - 1) < 0.005,
  `${back.dps} DPS once it was a gcsim config, ${national.dps} before`
)
done('its attacks listed, its stats weighed, to a gcsim config and back')

const found = await call('search_rotations', { members, seconds: 10 })
assert(found.dps >= national.dps, `${found.dps} DPS is worse than the start`)
// (GitHub's 4 slow cores try about 200, as a search leaves two to other programs; a Mac 3,000)
assert(found.rotationsTried > 50, `only ${found.rotationsTried} were tried`)
const { dps: foundAgain } = await call('simulate_team', found.team)
assert.equal(foundAgain, found.dps, 'the rotation found does what was said')
done(`${found.rotationsTried} rotations tried, the best: ${found.dps} DPS`)

// (the protocol of 2025, then the one that newer apps ask for first)
const newer = await connected({ versionNegotiation: { mode: 'auto' } })
for (const by of [client, newer]) {
  const { name: team } = await call('simulate_team', national.team, by)
  const { link } = await call('open_team', { team, onlyLink: true }, by)
  assert.match(link, /^https:\/\/stellaroptimizer\.com\/#?\/?teams\/import/)
  const packed = link.slice(link.indexOf('data=z.') + 'data=z.'.length)
  const { source } = JSON.parse(
    inflateRawSync(Buffer.from(packed, 'base64url'))
  )
  assert.equal(source.name, 'Smoke Test', 'a team says which app it is from')
  await by.close()
}
done('all is well')
