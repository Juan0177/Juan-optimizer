#!/usr/bin/env node
/**
 * Finds the rotations of the known teams no guide has one for (libs/gi/agent/src/foundTeams.json),
 * with the search_rotations AI agents get:
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/rotations.mjs [main DPS…]
 *
 * A new team is an entry without `text`. By themselves these are searched, half a minute each; with
 * characters, all of theirs again. `around` has whom to play around, where that is not (only) the
 * main DPS: each is tried, the best rotation stays. teams.mjs then computes the teams' pages.
 */
import { writeFileSync } from 'node:fs'
import { FOUND_TEAMS, readJson, startAgent } from './agent.mjs'

const SECONDS = 30

const mains = process.argv.slice(2)
const known = readJson(FOUND_TEAMS)

// (a line for each team, so that a change shows which teams it is in)
const save = () =>
  writeFileSync(
    FOUND_TEAMS,
    `{\n${Object.entries(known)
      .map(
        ([main, teams]) =>
          `  ${JSON.stringify(main)}: {\n${Object.entries(teams)
            .map(
              ([id, team]) =>
                `    ${JSON.stringify(id)}: ${JSON.stringify(team)}`
            )
            .join(',\n')}\n  }`
      )
      .join(',\n')}\n}\n`
  )

const { call, close } = await startAgent()
for (const [main, teams] of Object.entries(known))
  for (const [id, team] of Object.entries(teams)) {
    if (mains.length ? !mains.includes(main) : team.text) continue
    const { kind, members, around } = team
    let best
    for (const mainDps of around ?? [main]) {
      const found = await call('search_rotations', {
        members: members.map((character) => ({ character })),
        mainDps,
        seconds: SECONDS,
      })
      console.log(`${found.dps} DPS  ${id} (${mainDps}): ${found.rotation}`)
      if (!best || found.dps > best.dps) best = found
    }
    const { rotation, opener, rotationSeconds } = best
    teams[id] = {
      kind,
      members,
      ...(around && { around }),
      text: rotation,
      ...(opener && { opener }),
      seconds: rotationSeconds,
    }
    save()
  }
await close()
