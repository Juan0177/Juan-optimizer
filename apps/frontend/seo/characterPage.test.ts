// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { descriptionOf } from './characterPage.mts'
import type { Character } from './characters.mts'
import { buildIn, rolesOf } from './characterTeams.mts'
import { MAX_DESCRIPTION } from './shell.mts'
import type { Teams } from './teams.mts'

it.each([
  'seo-teams.json',
  'seo-teams-beta.json',
])('the descriptions from %s have the best weapon and sets, and a search shows them whole', (file) => {
  const data: Teams = JSON.parse(
    readFileSync(resolve(__dirname, '..', file), 'utf8')
  )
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
