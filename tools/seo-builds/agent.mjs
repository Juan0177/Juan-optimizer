/**
 * The tools AI agents get, for the scripts here. They need `nx build mcp`, and with `--beta`, for the
 * beta site's numbers, `GO_BETA=1 nx build mcp`
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { withBeta } from '../../apps/frontend/seo/betaTeams.mts'

export const ROOT = resolve(import.meta.dirname, '../..')
export const isBeta = process.argv.includes('--beta')
export const TEMPLATES = resolve(ROOT, 'engine/packages/sim/src/templates.json')
export const FOUND_TEAMS = resolve(ROOT, 'libs/gi/agent/src/foundTeams.json')
/** What a beta adds to them and changes */
export const FOUND_TEAMS_BETA = resolve(
  ROOT,
  'libs/gi/agent/src/foundTeamsBeta.json'
)

export const TEAMS = resolve(ROOT, 'apps/frontend/seo-teams.json')
export const TEAMS_BETA = resolve(ROOT, 'apps/frontend/seo-teams-beta.json')
/** All weapons and sets for each member of these teams */
export const RANKINGS = resolve(ROOT, 'apps/frontend/seo-rankings.json')
export const RANKINGS_BETA = resolve(
  ROOT,
  'apps/frontend/seo-rankings-beta.json'
)

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** What was computed so far: with `--beta`, what the beta site shows */
export const readTeams = () =>
  isBeta && existsSync(TEAMS_BETA)
    ? withBeta(readJson(TEAMS), readJson(TEAMS_BETA))
    : readJson(TEAMS)

/** "Staff of Homa" -> "StaffOfHoma" */
export const keyOf = (name) =>
  name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

const WEAPON_NAMES = readJson(
  resolve(
    ROOT,
    'libs/gi/dm-localization/assets/locales/en/weaponNames_gen.json'
  )
)
/** (a beta's weapon keeps the key it got before it had its name) */
export const weaponKeyOf = (name) =>
  Object.keys(WEAPON_NAMES).find((key) => WEAPON_NAMES[key] === name) ??
  keyOf(name)

export async function startAgent() {
  // (the name a team opened from its page says it is from)
  const client = new Client({ name: 'Stellar Optimizer', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        resolve(
          ROOT,
          `dist/apps/mcp${isBeta ? '-beta' : ''}/skills/stellar-optimizer/scripts/main.mjs`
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
