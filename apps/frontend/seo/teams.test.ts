// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
// biome-ignore lint/style/noRestrictedImports: what the app opens by these addresses
import { isGuideTeam } from '../../../libs/gi/ui/src/util/teamShare'
import { openPath, type Teams } from './teams.mts'

it.each([
  'seo-teams.json',
  'seo-teams-beta.json',
])('the app can open every team of %s by its address', (file) => {
  const { teams }: Teams = JSON.parse(
    readFileSync(resolve(__dirname, '..', file), 'utf8')
  )
  const addresses = teams.map((team) => openPath(team).replace('#/t/', ''))
  expect(addresses.length).toBeGreaterThan(50)
  expect(new Set(addresses).size).toBe(addresses.length)
  expect(addresses.filter((address) => !isGuideTeam(address))).toEqual([])
})
