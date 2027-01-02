// @vitest-environment node
import { expect, it } from 'vitest'
import { descriptionOf } from './characterPage.mts'
import type { Character } from './characters.mts'
import { buildIn, rolesOf } from './characterTeams.mts'
import { numbersFile, unpackNumbers } from './numbersFile.mts'
import { USUAL } from './settings'
import { MAX_DESCRIPTION, readJson } from './shell.mts'

it.each([
  false,
  true,
])('the descriptions have the best weapon and sets, and a search shows them whole (beta: %s)', (isBeta) => {
  const data = unpackNumbers(readJson(numbersFile(USUAL, isBeta)))
  const wrong = Object.keys(data.upgrades).flatMap((name) => {
    const roles = rolesOf(name, data)
    if (!roles.length) return []
    const { weapon, sets } = buildIn(roles[0]!.teams)
    const text = descriptionOf(
      { name } as Character,
      { roles, html: '' },
      data.game
    )
    return text.length <= MAX_DESCRIPTION &&
      text.includes(weapon.weapon) &&
      text.includes(sets.sets)
      ? []
      : [text]
  })
  expect(wrong).toEqual([])
})
