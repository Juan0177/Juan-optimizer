// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import type { Character } from './characters.mts'
import { llmsTxt } from './llms.mts'
import type { Site } from './parts.mts'
import { rolesIn } from './roles.mts'
import type { Teams } from './teams.mts'
import { setsText } from './words'

const data: Teams = JSON.parse(
  readFileSync(resolve(__dirname, '..', 'seo-teams.json'), 'utf8')
)
/** (the Traveler has other names on the site) */
const NAMES = Object.keys(data.upgrades).filter((name) => !name.includes('('))

it("says what each team's DPS is with, also where the best build is another one", () => {
  const lines = llmsTxt(
    { opts: { siteName: 'Site', siteUrl: 'https://site/' }, data } as Site,
    NAMES.map((name) => ({ name, key: name.replace(/ /g, '') }) as Character)
  ).split('\n')
  const wrong = NAMES.flatMap((name) => {
    const said = lines.find((line) => line.startsWith(`- [${name}]`))
    const byRole = said?.split('): ')[1]?.split('; ') ?? []
    return rolesIn(name, data.teams).flatMap(({ teams: [best] }, i) => {
      const { weapon, sets } = best!.member
      const worn = [`${weapon.name} R${weapon.refinement}`, setsText(sets)]
      return worn.every((gear) => byRole[i]?.includes(gear))
        ? []
        : [`${name}: ${byRole[i]}, not with ${worn.join(' and ')}`]
    })
  })
  expect(NAMES.length).toBeGreaterThan(100)
  expect(wrong).toEqual([])
})
