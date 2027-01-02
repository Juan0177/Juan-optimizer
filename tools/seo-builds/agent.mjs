/**
 * The tools AI agents get, for the numbers of the guides. They need `GO_RELEASED=1 nx build mcp`,
 * and for the beta site's numbers `GO_BETA=1 nx build mcp`.
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

/** Beside a packed worker (pack.mjs), else where they are built */
export const AGENTS = ['agents', '../../dist/apps']
  .map((folder) => resolve(import.meta.dirname, folder))
  .find(existsSync)

/** Where an answer has the KQM tab's own numbers for the team (apps/mcp/src/server.ts) */
const KQM_FIGURES = 'stellaroptimizer.com/kqm'

/**
 * An answer with the numbers of the KQM tab, which a team's page opens. `byItself`: how much of them
 * the same builds do when they are given and only played, over more random hits.
 */
function asInTab({ structuredContent: answer, _meta }) {
  const kqm = _meta?.[KQM_FIGURES]
  return kqm
    ? {
        ...answer,
        ...kqm,
        members: answer.members.map((member, i) => ({
          ...member,
          ...kqm.members[i],
        })),
        byItself: answer.dps / kqm.dps,
      }
    : answer
}

export const scriptsOf = (isBeta) =>
  `mcp${isBeta ? '-beta' : ''}/skills/stellar-optimizer/scripts`
export const agentScripts = (isBeta) => resolve(AGENTS, scriptsOf(isBeta))

export async function startAgent(isBeta) {
  // (the name a team opened from its page says it is from)
  const client = new Client({ name: 'Stellar Optimizer', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve(agentScripts(isBeta), 'main.mjs')],
      stderr: 'inherit',
      // (the agent is only given what stands here: its tools are not counted as somebody's visit)
      env: { STELLAR_OPTIMIZER_USAGE: 'off' },
    })
  )
  return {
    version: client.getServerVersion().version,
    async call(name, input) {
      const answer = await client.callTool(
        { name, arguments: input },
        { timeout: 900_000 }
      )
      if (answer.isError) throw new Error(`${name}: ${answer.content[0].text}`)
      return asInTab(answer)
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

/** `run` for each of `items`, `atOnce` of them side by side, the results in the items' order */
export async function each(items, run, atOnce = 4) {
  const results = []
  let next = 0
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (next < items.length) {
        const at = next++
        results[at] = await run(items[at])
      }
    })
  )
  return results
}
