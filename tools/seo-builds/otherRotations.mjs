/**
 * The rotations that suit a known team better than its own with a constellation of its main DPS, on
 * the weapon they would wish for, or in another fight than the usual one
 * (libs/gi/agent/src/otherRotations.json): what the tools play then, so that they say what the pages
 * do. With --beta: those of the beta site (otherRotationsBeta.json), without what is the same.
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SETTINGS, USUAL } from '../../apps/frontend/seo/settings.ts'
import { isBeta, keyOf, ROOT, readJson, weaponKeyOf } from './files.mjs'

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

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const idOf = ({ members }) =>
  members.map(({ character }) => keyOf(character)).join('-')

/** By the constellation and the weapon of each team's main DPS */
function rotationsOf({ teams, upgrades }) {
  const entries = Object.entries(upgrades)
    .flatMap(([character, byRole]) =>
      Object.values(byRole).map((best) => [character, best])
    )
    .flatMap(([character, { members, weapon, rotations }]) => {
      const team = teams.find(
        (team) => team.members.map((m) => m.character).join() === members.join()
      )
      if (team?.mainDps !== character || !rotations) return []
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

/** …and by the fight, where the team's own or any of those are others there than in the usual one */
function inEveryFight(numbers) {
  const found = new Map(
    SETTINGS.map((setting) => {
      const data = numbers.get(setting)
      const own = new Map(data.teams.map((team) => [idOf(team), team]))
      return [setting, { own, others: rotationsOf(data) }]
    })
  )
  const usual = found.get(USUAL)
  const entries = [...usual.own].flatMap(([id, { rotation, opener }]) => {
    const others = usual.others[id] ?? {}
    const inFights = [...found].flatMap(([setting, there]) => {
      const now = there.own.get(id)
      const isOther = now.rotation !== rotation || now.opener !== opener
      const its = there.others[id] ?? {}
      if (!isOther && isSame(its, others)) return []
      const own = isOther && {
        text: now.rotation,
        ...(now.opener && { opener: now.opener }),
      }
      return [[setting, { ...own, ...its }]]
    })
    const all = {
      ...others,
      ...(inFights.length && { inFights: Object.fromEntries(inFights) }),
    }
    return Object.keys(all).length ? [[id, all]] : []
  })
  return Object.fromEntries(entries)
}

/** …without what is the same: a team of the released ones that has no others any more has `{}` */
function changedOf(all) {
  const released = readJson(OUT)
  return Object.fromEntries(
    [...new Set([...Object.keys(all), ...Object.keys(released)])]
      .map((id) => [id, all[id] ?? {}])
      .filter(([id, its]) => !isSame(its, released[id]))
  )
}

/** From every fight's numbers */
export function writeOtherRotations(numbers) {
  const all = inEveryFight(numbers)
  const lines = Object.entries(isBeta ? changedOf(all) : all)
    .map(([id, its]) => `  ${JSON.stringify(id)}: ${JSON.stringify(its)}`)
    .sort()
  writeFileSync(isBeta ? OUT_BETA : OUT, `{\n${lines.join(',\n')}\n}\n`)
}
