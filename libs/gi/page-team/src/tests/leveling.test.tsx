/** A found result that takes leveling artifacts: how many, and what the team does until then */
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamRotation,
  teamOptResultGear,
} from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, render, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  artifactsToLevel,
  LevelingNote,
  useLeveling,
} from '../TeamOptimize/leveling'
import { replayTeam } from '../TeamOptimize/tests/replayTeam'
import { InApp, standInForBrowser } from './openTeam'

beforeAll(() => {
  standInForBrowser()
  vi.stubGlobal('Worker', undefined)
})
afterEach(cleanup)

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']

/** A result with two goblets of the bag: Bennett's +0, Sucrose's a 4★ at `other` */
function foundTeam(other: number) {
  const { database, teamId, apply } = replayTeam(
    MEMBERS,
    'Bennett Q E N1 W15 -> Sucrose E N2',
    2
  )
  database.weapons.ensureEquipments()
  const goblet = (rarity: 4 | 5, level: number) =>
    database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey: 'goblet',
      rarity,
      level,
      mainStatKey: 'atk_',
      substats: [],
      location: '',
      lock: false,
    })
  const bennett = goblet(5, 0)
  const sucrose = goblet(4, other)
  apply()
  const result = {
    optimized: MEMBERS,
    builds: { Bennett: { goblet: bennett }, Sucrose: { goblet: sucrose } },
    weapons: {},
  } as unknown as TeamOptResult
  const teamOpt = {
    ...database.teams.get(teamId)!.teamOpt!,
    assumeMaxMain: true,
  }
  return { database, teamId, bennett, sucrose, result, teamOpt }
}

it('lists what is below its rarity’s maximum, where the run counted it as leveled', () => {
  const { database, bennett, sucrose, result, teamOpt } = foundTeam(12)
  const toLevel = (assumeMaxMain: boolean) =>
    artifactsToLevel(database, result, { ...teamOpt, assumeMaxMain })
  expect(toLevel(true)).toEqual([bennett, sucrose])
  expect(toLevel(false)).toEqual([])
  database.arts.set(sucrose, { level: 16 })
  expect(toLevel(true)).toEqual([bennett])
})

it('tells the DPS until then: the one the team has once it wears the builds', async () => {
  const { database, teamId, bennett, sucrose, result, teamOpt } = foundTeam(16)
  const overrides = {
    ...teamOptResultGear(database, teamId, result),
    mainStatAssumptionLevel: 20,
  }
  const { result: hook } = renderHook(
    () => useLeveling(teamId, result, teamOpt, overrides),
    {
      wrapper: ({ children }) => <InApp database={database}>{children}</InApp>,
    }
  )
  expect(hook.current?.count).toBe(1)
  await waitFor(() => expect(hook.current?.total).toBeGreaterThan(0))
  database.arts.set(bennett, { location: 'Bennett' })
  database.arts.set(sucrose, { location: 'Sucrose' })
  const damage = (mainStatAssumptionLevel: number) =>
    evaluateTeamRotation(database, teamId, 'F', {
      arts: {},
      attacks: teamOpt.attacks,
      mainStatAssumptionLevel,
    })!.total
  expect(hook.current?.total).toBeCloseTo(damage(0), 3)
  expect(damage(20)).toBeGreaterThan(damage(0) * 1.01)
})

it('says both on one line', () => {
  const { container, rerender } = render(
    <ThemeProvider theme={theme}>
      <LevelingNote leveling={{ count: 9 }} rotationTime={20} />
    </ThemeProvider>
  )
  expect(container.textContent).toBe('Artifacts to level for this DPS: 9')
  rerender(
    <ThemeProvider theme={theme}>
      <LevelingNote leveling={{ count: 9, total: 2e6 }} rotationTime={20} />
    </ThemeProvider>
  )
  expect(container.textContent).toBe(
    'Artifacts to level for this DPS: 9·As they are now: 100,000 DPS'
  )
})
