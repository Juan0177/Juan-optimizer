/**
 * The rotations our own search found (libs/gi/agent/src/foundTeams.json): of teams no guide has one
 * for, and of those where it does more than the guide's. The tools play them.
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isBeta, keyOf, ROOT, readJson } from './files.mjs'

const inAgent = (file) => resolve(ROOT, 'libs/gi/agent/src', file)
/** What a beta adds to them and changes is in a file of its own */
const FILES = [
  inAgent('foundTeams.json'),
  ...(isBeta ? [inAgent('foundTeamsBeta.json')] : []),
]
const OWN = FILES.at(-1)
const guides = readJson(resolve(ROOT, 'engine/packages/sim/src/templates.json'))
/** By main DPS, then by members */
export const found = readJson(OWN)
const idOf = (members) => [...members].sort().join()
/** As the tools look for them: the beta's, ours, a guide's */
const known = [found, ...(isBeta ? [readJson(FILES[0])] : []), guides]
const knownAs = (id) =>
  known
    .flatMap((teams) => Object.values(teams).flatMap(Object.values))
    .find(({ members }) => idOf(members) === id)

/** Whom the known teams are built around */
export const MAINS = [
  ...new Set([guides, ...FILES.map(readJson)].flatMap(Object.keys)),
]

/** (a line for each team, so that a change shows which teams it is in) */
export const saveFound = () =>
  writeFileSync(
    OWN,
    `{\n${Object.entries(found)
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

/** A known team is played as its numbers say from now on */
export function keepFound({
  members,
  mainDps,
  rotation,
  opener,
  rotationSeconds: seconds,
}) {
  const id = idOf(members.map(({ character }) => keyOf(character)))
  const { kind, members: keys, around, ...now } = knownAs(id)
  if (now.text === rotation && now.opener === opener) return
  const main = keyOf(mainDps)
  const keyIn = (teams = {}) =>
    Object.keys(teams).find((key) => idOf(teams[key].members) === id)
  const at = keyIn(found[main]) ?? keys.join('-')
  // (with another rotation, another of them can do the most)
  for (const [other, teams] of Object.entries(found)) {
    if (other !== main) delete teams[keyIn(teams)]
    if (!Object.keys(teams).length) delete found[other]
  }
  found[main] = {
    ...found[main],
    [at]: {
      kind,
      members: keys,
      ...(around && { around }),
      text: rotation,
      ...(opener && { opener }),
      seconds,
    },
  }
}
