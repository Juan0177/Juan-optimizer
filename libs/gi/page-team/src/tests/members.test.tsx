// @vitest-environment jsdom
/** The members on Team optimize: set up, changed and moved there, and played at their builds' levels */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'
import { waitFor } from '@testing-library/react'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { click, control, dialog, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const errors: string[] = []
beforeEach(() => {
  // (without one, the page works its DPS out itself)
  vi.stubGlobal('Worker', undefined)
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const text = args.map(String).join(' ')
    if (!text.includes('Could not parse CSS stylesheet')) errors.push(text)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(errors).toEqual([])
})

const TALENTS = { auto: 9, skill: 9, burst: 9 }
/** Bennett and Sucrose at C6 with a played rotation */
function played() {
  const team = replayTeam(
    ['Bennett', 'Sucrose'],
    'Bennett Q E N1 -> Sucrose E N4 W15 N2',
    6
  )
  team.database.weapons.ensureEquipments()
  team.apply()
  return team
}
const lineup = (database: ArtCharDatabase, teamId: string) =>
  teamOptMembers(database, teamId).map(({ characterKey }) => characterKey)
/** The DPS the page's header shows */
const shownDps = () =>
  // (twice: an invisible copy keeps its room)
  Number(/([\d,]+)\1(?:Team|Current) DPS/.exec(text())?.[1].replace(/,/g, ''))
/** The DPS of the team as it now is */
function dpsOf(database: ArtCharDatabase, teamId: string) {
  const { attacks, rotationTime } = database.teams.get(teamId)!.teamOpt!
  const { total } = evaluateTeamRotation(database, teamId, 'F', {
    arts: {},
    attacks,
  })!
  return Math.round(total / rotationTime!)
}
const settled = { timeout: 20_000 }

describe('a member on Team optimize', () => {
  it('has its constellation set there, and the DPS follows', async () => {
    const { database, teamId } = played()
    await openTeam({ database, teamId }, 'optimize')
    await waitFor(
      () => expect(shownDps()).toBe(dpsOf(database, teamId)),
      settled
    )
    const before = shownDps()
    click('Edit levels and gear…', panel('Members'))
    expect(text(dialog())).toContain('Bennett')
    click('Constellation Lv. 0', dialog())
    expect(database.chars.get('Bennett')!.constellation).toBe(0)
    await waitFor(() => {
      expect(shownDps()).toBeLessThan(before)
      expect(shownDps()).toBe(dpsOf(database, teamId))
    }, settled)
  })

  it('leaves the team there, and Undo brings it back', async () => {
    const { database, teamId } = played()
    await openTeam({ database, teamId }, 'optimize')
    const { loadoutData, teamOpt } = database.teams.get(teamId)!
    click('Change, move or remove', panel('Members'))
    click('Remove from team')
    expect(lineup(database, teamId)).toEqual(['Sucrose'])
    click('Undo')
    expect(database.teams.get(teamId)!.loadoutData).toEqual(loadoutData)
    expect(database.teams.get(teamId)!.teamOpt!.attacks).toEqual(
      teamOpt!.attacks
    )
  })

  it('changes places there', async () => {
    const { database, teamId } = played()
    await openTeam({ database, teamId }, 'optimize')
    click('Change, move or remove', panel('Members'))
    expect(control('Move left')).toBeUndefined()
    click('Move right')
    expect(lineup(database, teamId)).toEqual(['Sucrose', 'Bennett'])
  })
})

describe('an imported team', () => {
  it('plays at the levels its builds came with, or at yours', async () => {
    const { database, teamId } = played()
    const buildTcId = database.buildTcs.new({
      ...initCharTC('Bennett', 'SapwoodBlade'),
      origin: 'import',
      character: { level: 90, ascension: 6, constellation: 0, talent: TALENTS },
    })
    database.teams.set(teamId, ({ loadoutData: [bennett, ...others] }) => ({
      loadoutData: [
        { ...bennett!, buildType: 'tc' as const, buildTcId },
        ...others,
      ],
    }))
    await openTeam({ database, teamId }, 'optimize')
    await waitFor(
      () => expect(shownDps()).toBe(dpsOf(database, teamId)),
      settled
    )
    const imported = shownDps()

    click('Mine: C6')
    expect(database.buildTcs.get(buildTcId)!.character).toBeUndefined()
    await waitFor(() => {
      expect(shownDps()).toBeGreaterThan(imported)
      expect(shownDps()).toBe(dpsOf(database, teamId))
    }, settled)

    click('Imported: C0')
    expect(database.buildTcs.get(buildTcId)!.character!.constellation).toBe(0)
    await waitFor(() => expect(shownDps()).toBe(imported), settled)
  })
})
