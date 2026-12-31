#!/usr/bin/env node
/**
 * The rotations that suit a known team better than its own with a constellation of its main DPS, or
 * on the weapon they would wish for (libs/gi/agent/src/otherRotations.json): what the tools play
 * then, so that they say what the character pages do. teams.mjs writes them; by itself:
 *
 *   node tools/seo-builds/otherRotations.mjs
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { keyOf, ROOT, readJson } from './agent.mjs'

const TEAMS = resolve(ROOT, 'apps/frontend/seo-teams.json')
const OUT = resolve(ROOT, 'libs/gi/agent/src/otherRotations.json')
const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6]

/** From which constellation on each is played; without a text, the team's own again */
function stepsOf(rotations, on) {
  const steps = []
  for (const from of CONSTELLATIONS) {
    const { rotation: text, opener } =
      rotations.find((each) => each[on]?.includes(from)) ?? {}
    if (text !== steps.at(-1)?.text)
      steps.push({ from, text, ...(opener && { opener }) })
  }
  return steps
}

export function writeOtherRotations({ teams, upgrades, asMainDps }) {
  const lines = [upgrades, asMainDps]
    .flatMap(Object.entries)
    .flatMap(([character, { members, weapon, rotations }]) => {
      const { mainDps } = teams.find(
        (team) => team.members.map((m) => m.character).join() === members.join()
      )
      if (mainDps !== character || !rotations) return []
      const free = stepsOf(rotations, 'free')
      const withWeapon = stepsOf(rotations, 'withWeapon')
      return `  ${JSON.stringify(members.map(keyOf).join('-'))}: ${JSON.stringify(
        {
          ...(free.length && { free }),
          // (also where it is only the team's own on that weapon)
          ...(weapon && { weapon: keyOf(weapon.name) }),
          ...(withWeapon.length && { withWeapon }),
        }
      )}`
    })
    .sort()
  writeFileSync(OUT, `{\n${lines.join(',\n')}\n}\n`)
}

if (process.argv[1] === import.meta.filename)
  writeOtherRotations(readJson(TEAMS))
