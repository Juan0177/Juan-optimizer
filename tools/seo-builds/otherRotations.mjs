#!/usr/bin/env node
/**
 * The rotations that suit a known team better than its own with a constellation of its main DPS, or
 * on the weapon they would wish for (libs/gi/agent/src/otherRotations.json): what the tools play
 * then, so that they say what the character pages do. teams.mjs writes them; by itself:
 *
 *   node tools/seo-builds/otherRotations.mjs
 *
 * With --beta: those of the beta site (otherRotationsBeta.json), without what is the same.
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  isBeta,
  keyOf,
  ROOT,
  readJson,
  readTeams,
  weaponKeyOf,
} from './agent.mjs'

const OUT = resolve(ROOT, 'libs/gi/agent/src/otherRotations.json')
const OUT_BETA = resolve(ROOT, 'libs/gi/agent/src/otherRotationsBeta.json')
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

function rotationsOf({ teams, upgrades }) {
  const entries = Object.entries(upgrades)
    .flatMap(([character, byRole]) =>
      Object.values(byRole).map((best) => [character, best])
    )
    .flatMap(([character, { members, weapon, rotations }]) => {
      const { mainDps } = teams.find(
        (team) => team.members.map((m) => m.character).join() === members.join()
      )
      if (mainDps !== character || !rotations) return []
      const free = stepsOf(rotations, 'free')
      const withWeapon = stepsOf(rotations, 'withWeapon')
      return [
        [
          members.map(keyOf).join('-'),
          {
            ...(free.length && { free }),
            // (also where it is only the team's own on that weapon)
            ...(weapon && { weapon: weaponKeyOf(weapon.name) }),
            ...(withWeapon.length && { withWeapon }),
          },
        ],
      ]
    })
  return Object.fromEntries(entries)
}

/** …without what is the same: a team of the released ones that has no others any more has `{}` */
function changedOf(all) {
  const released = readJson(OUT)
  return Object.fromEntries(
    [...new Set([...Object.keys(all), ...Object.keys(released)])]
      .map((id) => [id, all[id] ?? {}])
      .filter(
        ([id, its]) => JSON.stringify(its) !== JSON.stringify(released[id])
      )
  )
}

export function writeOtherRotations(data) {
  const all = rotationsOf(data)
  const lines = Object.entries(isBeta ? changedOf(all) : all)
    .map(([id, its]) => `  ${JSON.stringify(id)}: ${JSON.stringify(its)}`)
    .sort()
  writeFileSync(isBeta ? OUT_BETA : OUT, `{\n${lines.join(',\n')}\n}\n`)
}

if (process.argv[1] === import.meta.filename) writeOtherRotations(readTeams())
