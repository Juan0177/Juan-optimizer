#!/usr/bin/env node
/**
 * Computes what the team pages say (apps/frontend/seo-teams.json), with the tools AI agents get
 * (apps/mcp), so a page and an agent give the same answer: each known team's DPS, builds and Energy
 * needs, and the best weapons and artifact sets for each member.
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/teams.mjs [character…]
 *
 * With characters, only their teams are computed again. All of them take about 15 minutes.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { writeExample } from './example.mjs'

const ROOT = resolve(import.meta.dirname, '../..')
const OUT = resolve(ROOT, 'apps/frontend/seo-teams.json')
const SIDE_BY_SIDE = 4
const WEAPONS = 8
const SETS = 5
const FOUND_BY_US = 'Stellar Optimizer search'

const only = process.argv.slice(2)
const templates = JSON.parse(
  readFileSync(resolve(ROOT, 'engine/packages/sim/src/templates.json'), 'utf8')
)

// (the name a team opened from its page says it is from)
const client = new Client({ name: 'Stellar Optimizer', version: '1' })
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [
      resolve(ROOT, 'dist/apps/mcp/skills/stellar-optimizer/scripts/main.mjs'),
    ],
    stderr: 'inherit',
  })
)
async function call(name, input) {
  const { isError, content, structuredContent } = await client.callTool(
    { name, arguments: input },
    { timeout: 600_000 }
  )
  if (isError) throw new Error(`${name}: ${content[0].text}`)
  return structuredContent
}

/** `run` for each of `items`, a few side by side, the results in the items' order */
async function each(items, run) {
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

const idOf = (members) => [...members].sort().join('/')

/** The known teams, each once: its rotation from a guide, and the one our search found, if any */
async function knownTeams() {
  const teams = new Map()
  for (const list of await each(
    Object.keys(templates),
    async (character) => (await call('find_teams', { character })).teams
  ))
    for (const team of list) {
      const id = idOf(team.members)
      const known = teams.get(id) ?? {}
      if (team.source.name === FOUND_BY_US) known.found ??= team
      else known.guide ??= team
      teams.set(id, known)
    }
  return [...teams.values()].map(({ guide, found }) => ({
    ...(guide ?? found),
    ...(guide && found && { found }),
  }))
}

async function answerOf({ mainDps, members, source, found }) {
  const { name, team, ...played } = await call('simulate_team', {
    members: members.map((character) => ({ character })),
  })
  const { link } = await call('open_team', { team: name, onlyLink: true })
  const better =
    found &&
    (await call('simulate_team', {
      ...team,
      rotation: found.rotation,
      opener: found.opener,
    }))
  const ranks = await each(team.members, async ({ character }) => {
    const { weapons, artifactSets } = await call('rank_builds', {
      ...team,
      rankFor: character,
      top: WEAPONS,
    })
    return {
      character,
      bestWeapons: weapons.map(({ mainStats, teamDps, ...weapon }) => weapon),
      setsWith: artifactSets[0]?.weapon,
      bestSets: artifactSets
        .slice(0, SETS)
        .map(({ sets, percentOfBest, missesEnergyNeeds }) => ({
          sets,
          percentOfBest,
          ...(missesEnergyNeeds && { missesEnergyNeeds }),
        })),
    }
  })
  console.log(`${played.dps} DPS  ${members.join(' / ')}`)
  return {
    mainDps,
    dps: played.dps,
    rotationSeconds: played.rotationSeconds,
    damagePerRotation: played.damagePerRotation,
    rotation: team.rotation,
    ...(team.opener && { opener: team.opener }),
    source,
    ...(better &&
      better.dps > played.dps && {
        better: { dps: better.dps, rotation: found.rotation },
      }),
    notes: played.warnings ?? [],
    members: team.members.map(
      ({ character, constellation, weapon, artifacts }, i) => {
        const { dps, sharePercent, energyRecharge, statsOnCharacterScreen } =
          played.members[i]
        const { substats, ...build } = artifacts
        return {
          character,
          constellation,
          dps,
          sharePercent,
          energyRecharge,
          weapon,
          ...build,
          stats: statsOnCharacterScreen,
          ...ranks[i],
        }
      }
    ),
    link,
  }
}

const known = await knownTeams()
const asked = known.filter(
  ({ members }) =>
    !only.length ||
    only.some((name) =>
      members.some((m) => m.toLowerCase().includes(name.toLowerCase()))
    )
)
console.log(`${asked.length} of ${known.length} teams`)
const kept =
  only.length && existsSync(OUT)
    ? JSON.parse(readFileSync(OUT, 'utf8')).teams.filter(
        ({ members }) =>
          !asked.some(
            (team) =>
              idOf(team.members) === idOf(members.map((m) => m.character))
          )
      )
    : []
const teams = [...kept, ...(await each(asked, answerOf))].sort(
  (a, b) => b.dps - a.dps
)
// (a line for each team, so that a change shows which teams it is in)
writeFileSync(
  OUT,
  `{
  "generated": "${new Date().toISOString().slice(0, 10)}",
  "version": "${client.getServerVersion().version}",
  "teams": [
${teams.map((team) => `    ${JSON.stringify(team)}`).join(',\n')}
  ]
}
`
)
writeExample(teams)
await client.close()
console.log(`${teams.length} teams in ${OUT}`)
