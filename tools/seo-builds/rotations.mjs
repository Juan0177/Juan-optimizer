#!/usr/bin/env node
/**
 * Finds the rotations of the known teams no guide has one for (libs/gi/agent/src/foundTeams.json),
 * with the search_rotations AI agents get:
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/rotations.mjs [main DPS…]
 *
 * A new team is an entry without `text`. By themselves these are searched, half a minute each; with
 * characters, all of theirs again. `around` has whom to play around, where that is not (only) the
 * main DPS. Each is tried, and what the tools write by themselves for a new team: the best rotation
 * stays. teams.mjs then computes the teams' pages.
 *
 * With --beta: the beta site's, with the unreleased characters and kits (foundTeamsBeta.json). It
 * can have known teams too, which are only kept there when another rotation does more now.
 */
import { writeFileSync } from 'node:fs'
import {
  FOUND_TEAMS,
  FOUND_TEAMS_BETA,
  isBeta,
  lackingEnergy,
  readJson,
  startAgent,
  TEMPLATES,
} from './agent.mjs'

const SECONDS = 30
/** What each percent of Energy Recharge a team lacks costs a rotation, a share of its DPS */
const LACKING_COSTS = 0.002
/** A known rotation stays where another does less than this many times as much: that is a tie */
const WORTH = 1.02

const FILE = isBeta ? FOUND_TEAMS_BETA : FOUND_TEAMS
const mains = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
const known = readJson(FILE)
const idOf = (members) => [...members].sort().join()
const released = new Set(
  [TEMPLATES, FOUND_TEAMS]
    .flatMap((file) => Object.values(readJson(file)))
    .flatMap(Object.values)
    .map(({ members }) => idOf(members))
)

// (a line for each team, so that a change shows which teams it is in)
const save = () =>
  writeFileSync(
    FILE,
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
/** The team on this rotation, or on the one the tools have for it, on builds of its own */
const played = async (members, { rotation, opener } = {}) => {
  const answer = await call('simulate_team', {
    members,
    ...(rotation && { rotation }),
    ...(opener && { opener }),
  })
  const { dps, rotationSeconds, team } = answer
  const { rotation: text } = team
  console.log(`${dps} DPS  ${members.map((m) => m.character)}: ${text}`)
  return {
    worth: dps * (1 - LACKING_COSTS * lackingEnergy(answer)),
    seconds: rotationSeconds,
    text,
    ...(team.opener && { opener: team.opener }),
  }
}
for (const [main, teams] of Object.entries(known))
  for (const [id, team] of Object.entries(teams)) {
    if (mains.length ? !mains.includes(main) : team.text) continue
    const { kind, members: keys, around } = team
    const members = keys.map((character) => ({ character }))
    const own = await played(members)
    const isKnown = isBeta && released.has(idOf(keys))
    let best = isKnown ? { ...own, worth: WORTH * own.worth } : own
    for (const mainDps of around ?? [main]) {
      const found = await call('search_rotations', {
        members,
        mainDps,
        seconds: SECONDS,
      })
      const answer = await played(members, found)
      if (answer.worth > best.worth) best = answer
    }
    const { text, opener, seconds } = best
    if (isKnown && text === own.text) delete teams[id]
    else
      teams[id] = {
        kind,
        members: keys,
        ...(around && { around }),
        text,
        ...(opener && { opener }),
        seconds,
      }
    save()
  }
await close()
