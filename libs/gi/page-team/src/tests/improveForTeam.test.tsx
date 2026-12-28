// @vitest-environment jsdom
/** Improving a member's artifacts for the whole team's rotation: the way there, and back */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { teamRotationTargets } from '@genshin-optimizer/gi/db'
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
import { click, control, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
// (whole pages: slow on a busy machine)
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const errors: string[] = []
beforeEach(() => {
  vi.stubGlobal('Worker', undefined)
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const text = args.map(String).join(' ')
    // (jsdom knows no container queries)
    if (!text.includes('Could not parse CSS stylesheet')) errors.push(text)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(errors).toEqual([])
})

const slow = { timeout: 30_000 }
const USE = 'Use Team DPS'
const HIT = ['normal', '0']

type Team = Pick<ReturnType<typeof testTeam>, 'database' | 'teamId'>
const datumOf = ({ database, teamId }: Team, key: CharacterKey) =>
  database.teams
    .get(teamId)!
    .loadoutData.find(
      (datum) => database.teamChars.get(datum?.teamCharId)?.key === key
    )!
const optConfigIdOf = (team: Team, key: CharacterKey) =>
  team.database.teamChars.get(datumOf(team, key).teamCharId)!.optConfigId
const targetOf = (team: Team, key: CharacterKey) =>
  team.database.optConfigs.get(optConfigIdOf(team, key))!.optimizationTarget
const optimizeFor = (
  team: Team,
  key: CharacterKey,
  target: readonly string[] | undefined
) =>
  team.database.optConfigs.set(optConfigIdOf(team, key), {
    optimizationTarget: target && [...target],
  })

/** Bennett and Sucrose with a rotation played */
function played() {
  const team = replayTeam(
    ['Bennett', 'Sucrose'],
    'Bennett Q E N1 -> Sucrose E N4'
  )
  team.apply()
  team.setTeamOpt((teamOpt) => {
    teamOpt.energySource = 'manual'
  })
  return team
}

describe('the Improve tab', () => {
  it.each([
    ['one hit', HIT],
    ['no target yet', undefined],
  ])('goes from %s to the team’s DPS, and back', async (_, target) => {
    const team = played()
    optimizeFor(team, 'Sucrose', target)
    optimizeFor(team, 'Bennett', HIT)
    await openTeam(team, 'Sucrose/upopt')
    click(USE)
    expect(targetOf(team, 'Sucrose')).toEqual(teamRotationTargets.team)
    expect(targetOf(team, 'Bennett')).toEqual(HIT)
    await waitFor(() => expect(control(USE)).toBeUndefined(), slow)
    await waitFor(
      () => expect(control(/^Team DPS [\d,]+Team rotation$/)).toBeTruthy(),
      slow
    )
    click('Undo')
    expect(targetOf(team, 'Sucrose')).toEqual(target)
    await waitFor(() => expect(control(USE)).toBeTruthy(), slow)
  })

  it.each([
    ['the team’s DPS', teamRotationTargets.team],
    ['the member’s own', teamRotationTargets.member],
  ])('says nothing with %s as the target', async (_, target) => {
    const team = played()
    optimizeFor(team, 'Sucrose', target)
    await openTeam(team, 'Sucrose/upopt')
    expect(text()).toContain('Artifacts to level')
    expect(control(USE)).toBeUndefined()
  })

  it('says nothing for a team without a rotation', async () => {
    const team = testTeam([{ key: 'HuTao' }, { key: 'Bennett' }])
    optimizeFor(team, 'HuTao', HIT)
    await openTeam(team, 'HuTao/upopt')
    expect(text()).toContain('Artifacts to level')
    expect(control(USE)).toBeUndefined()
  })
})

describe('a member’s menu on Team optimize', () => {
  const MENU = 'Change, move or remove'
  const IMPROVE = 'Improve artifacts'

  it('opens its Improve tab at the top, its target as it was', async () => {
    const team = played()
    optimizeFor(team, 'Bennett', HIT)
    await openTeam(team, 'optimize')
    const scrollTo = vi.spyOn(window, 'scrollTo')
    click(MENU, panel('Members'))
    expect(scrollTo).not.toHaveBeenCalled()
    click(IMPROVE)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
    await waitFor(() => expect(text()).toContain('Artifacts to level'), slow)
    expect(text()).toContain('Bennett')
    expect(targetOf(team, 'Bennett')).toEqual(HIT)
    expect(control(USE)).toBeTruthy()
  })

  it('has no way there for a theorycraft build: it has no artifacts', async () => {
    const team = played()
    const { database, teamId } = team
    const { teamCharId } = datumOf(team, 'Bennett')
    const buildTcId = database.buildTcs.newFromBuild(
      'Bennett',
      database.weapons.get(database.chars.get('Bennett')!.equippedWeapon),
      [],
      teamCharId
    )!
    database.teams.setLoadoutDatum(teamId, teamCharId, {
      buildType: 'tc',
      buildTcId,
    })
    await openTeam(team, 'optimize')
    click(MENU, panel('Members'))
    expect(control('Edit levels and gear…', document.body)).toBeTruthy()
    expect(control(IMPROVE)).toBeUndefined()
  })
})
