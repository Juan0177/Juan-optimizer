/** The tools AI agents get, for the scripts here. They need `GO_RELEASED=1 nx build mcp` */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

export const ROOT = resolve(import.meta.dirname, '../..')
export const TEMPLATES = resolve(ROOT, 'engine/packages/sim/src/templates.json')
export const FOUND_TEAMS = resolve(ROOT, 'libs/gi/agent/src/foundTeams.json')

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** "Staff of Homa" -> "StaffOfHoma" */
export const keyOf = (name) =>
  name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

export async function startAgent() {
  // (the name a team opened from its page says it is from)
  const client = new Client({ name: 'Stellar Optimizer', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        resolve(
          ROOT,
          'dist/apps/mcp/skills/stellar-optimizer/scripts/main.mjs'
        ),
      ],
      stderr: 'inherit',
    })
  )
  return {
    version: client.getServerVersion().version,
    async call(name, input) {
      const { isError, content, structuredContent } = await client.callTool(
        { name, arguments: input },
        { timeout: 600_000 }
      )
      if (isError) throw new Error(`${name}: ${content[0].text}`)
      return structuredContent
    },
    close: () => client.close(),
  }
}

/** How much Energy Recharge (%) the members of a played team lack for its Bursts, all together */
export const lackingEnergy = ({ members }) =>
  members.reduce(
    (sum, { energyRecharge: { has, needs } }) => sum + Math.max(0, needs - has),
    0
  )

const SIDE_BY_SIDE = 4

/** `run` for each of `items`, a few side by side, the results in the items' order */
export async function each(items, run) {
  const results = []
  let next = 0
  await Promise.all(
    Array.from({ length: SIDE_BY_SIDE }, async () => {
      while (next < items.length) {
        const at = next++
        results[at] = await run(items[at])
      }
    })
  )
  return results
}
