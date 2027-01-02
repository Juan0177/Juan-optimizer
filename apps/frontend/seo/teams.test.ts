// @vitest-environment node
import { expect, it } from 'vitest'
// biome-ignore lint/style/noRestrictedImports: what the app opens by these addresses
import { isGuideTeam } from '../../../libs/gi/ui/src/util/teamShare'
import { numbersFile } from './numbersFile.mts'
import { SETTINGS, USUAL } from './settings'
import { readJson } from './shell.mts'
import { openPath, type Teams } from './teams.mts'

it.each([
  false,
  true,
])('the app can open every team by its address, in each fight (beta: %s)', (isBeta) => {
  const addresses = SETTINGS.flatMap((fight) => {
    const { teams }: Teams = readJson(numbersFile(fight, isBeta))
    return teams.map((team) =>
      openPath({ ...team, ...(fight !== USUAL && { fight }) })
    )
  }).map((address) => address.replace('#/t/', ''))
  expect(addresses.length).toBeGreaterThan(300)
  expect(new Set(addresses).size).toBe(addresses.length)
  expect(addresses.filter((address) => !isGuideTeam(address))).toEqual([])
})
