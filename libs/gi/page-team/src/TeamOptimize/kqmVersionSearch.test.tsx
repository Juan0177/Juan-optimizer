/**
 * What a search gives a variant: which rotation wins (one found, the one it had, one tried from
 * another of the same members), with builds compared like for like, and what leaves it as it was
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyFoundRotation } from './foundRotation'
import { searchVersionRotation, tryVersionRotation } from './kqmVersionSearch'
import type { FoundRun, RotationPlayed } from './rotationSearchSource'
import { kqmBuilds } from './rotationSearchSource'
import { startRotationSearch } from './rotationSearchStart'
import type { FoundRotation } from './rotationSearchView'
import { LONGEST_ROTATION } from './rotationSearchView'
import { kqmRotationId, setWrittenRotation } from './rotationStore'

vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<
    typeof import('@genshin-optimizer/engine/optimizers/kqm')
  >()),
  kqmRunner: () => ({ release: () => {} }),
}))
vi.mock('./foundRotation', async (original) => ({
  ...(await original<typeof import('./foundRotation')>()),
  applyFoundRotation: vi.fn(async () => () => {}),
}))
vi.mock('./rotationSearchSource', async (original) => ({
  ...(await original<typeof import('./rotationSearchSource')>()),
  kqmBuilds: vi.fn(),
}))
vi.mock('./rotationSearchStart', async (original) => ({
  ...(await original<typeof import('./rotationSearchStart')>()),
  startRotationSearch: vi.fn(),
}))

const site = {
  i18n: { t: (key: string) => key.split(':').pop() ?? key } as unknown as i18n,
  gender: 'F' as const,
}
const OWN = 'Mavuika E Q'
function makeTeam(text = OWN) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: database.teamChars.new('Mavuika') },
      { teamCharId: database.teamChars.new('Bennett') },
    ] as LoadoutDatum[],
  })
  setWrittenRotation(database, kqmRotationId(teamId), { text, opener: '' })
  return { database, teamId }
}
type Team = ReturnType<typeof makeTeam>

const runOf = (text: string, isUnfinished = false) =>
  ({
    tab: 'kqm',
    text,
    ...(isUnfinished && { isUnfinished: true }),
  }) as unknown as FoundRun
const listed = (text: string, dps: number, isUnfinished = false) =>
  ({
    text,
    dps,
    opener: { text: '', counted: false },
    run: runOf(text, isUnfinished),
  }) as FoundRotation

/** The DPS each rotation has with the tab's own builds: how often they were looked for */
function builds(dps: Record<string, number>) {
  const find = vi.fn(async ({ text }: RotationPlayed) =>
    dps[text]
      ? { next: { shown: { dps: dps[text] } }, run: runOf(text) }
      : { failure: {} }
  )
  vi.mocked(kqmBuilds).mockReturnValue(find as never)
  return () => find.mock.calls.map(([{ text }]) => text)
}
const finds = (found: FoundRotation[], yours?: FoundRotation) =>
  vi
    .mocked(startRotationSearch)
    .mockResolvedValue({ found, yours, played: 0 } as never)

const token = () => ({ stopped: false, cancelled: false })
const search = ({ database, teamId }: Team, seed?: string, own = token()) =>
  searchVersionRotation({ database, ...site }, teamId, {
    seconds: 30,
    seed: seed ? { text: seed } : undefined,
    token: own,
    onView: () => {},
  })
/** What was made the version's own: the rotation, and whether its run came with it */
const taken = () =>
  vi
    .mocked(applyFoundRotation)
    .mock.calls.map(([{ rotation, run }]) => [
      rotation.text,
      run && ((run as { isUnfinished?: true }).isUnfinished ? 'quick' : 'full'),
    ])

beforeEach(() => vi.clearAllMocks())

describe('searchVersionRotation', () => {
  it('takes the best one found, or stays with its own where nothing beats that', async () => {
    const team = makeTeam()
    finds([listed('Mavuika Q E', 1100, true)], listed(OWN, 1000))
    expect(await search(team)).toMatchObject({ isNew: true, hasRun: true })
    finds([listed('Mavuika Q E', 1000)], listed(OWN, 1000))
    expect(await search(team)).toMatchObject({ isNew: false, hasRun: true })
    expect(taken()).toEqual([
      ['Mavuika Q E', 'quick'],
      [OWN, 'full'],
    ])
    expect(kqmBuilds).not.toHaveBeenCalled()
  })

  it('looks for none longer than usual; its own, however long, stays unless one beats it', async () => {
    const team = makeTeam()
    const own = { ...listed(OWN, 1000), isLong: true }
    finds([listed('Mavuika Q E', 990)], own)
    expect(await search(team)).toMatchObject({ isNew: false })
    expect(startRotationSearch).toHaveBeenCalledWith(
      expect.objectContaining({ longest: LONGEST_ROTATION })
    )
    finds([listed('Mavuika Q E', 1010)], own)
    expect(await search(team)).toMatchObject({ isNew: true })
  })

  it('begun from another’s rotation, its own one stays where it is better with builds found as well', async () => {
    const team = makeTeam()
    const seed = 'Mavuika Q E'
    finds([listed('Mavuika Q', 1000)], listed(seed, 900))
    const looked = builds({ [OWN]: 1050 })
    expect(await search(team, seed)).toMatchObject({ isNew: false })
    expect(looked()).toEqual([OWN])

    // (quick builds behind it get the tab's own before they are compared)
    finds([listed('Mavuika Q', 1000, true)], listed(seed, 900))
    const both = builds({ [OWN]: 1050, 'Mavuika Q': 1080 })
    expect(await search(team, seed)).toMatchObject({ isNew: true })
    expect(both()).toEqual([OWN, 'Mavuika Q'])

    finds([listed('Mavuika Q', 1100, true)], listed(seed, 900))
    const one = builds({ [OWN]: 1050 })
    expect(await search(team, seed)).toMatchObject({ isNew: true })
    expect(one()).toEqual([OWN])
    expect(taken()).toEqual([
      [OWN, 'full'],
      ['Mavuika Q', 'full'],
      ['Mavuika Q', 'quick'],
    ])
  })

  it('leaves a variant alone that was changed by hand, taken out or told to stop meanwhile', async () => {
    const own = token()
    const changes: ((team: Team) => void)[] = [
      ({ database, teamId }) =>
        setWrittenRotation(database, kqmRotationId(teamId), {
          text: 'Mavuika N4',
          opener: '',
        }),
      ({ database, teamId }) => database.teams.remove(teamId),
      () => {
        own.cancelled = true
      },
    ]
    for (const change of changes) {
      const team = makeTeam()
      vi.mocked(startRotationSearch).mockImplementation(async () => {
        change(team)
        return { found: [listed('Mavuika Q', 1100)], played: 0 } as never
      })
      expect(await search(team, undefined, own)).toBeUndefined()
    }
    expect(applyFoundRotation).not.toHaveBeenCalled()
  })

  it('takes the rotation without its builds where the settings changed meanwhile', async () => {
    const team = makeTeam()
    vi.mocked(startRotationSearch).mockImplementation(async () => {
      team.database.teams.initializeSettings(team.teamId, (t) => {
        t.teamOpt = {
          ...t.teamOpt!,
          kqm: { ...defaultTeamOptKqm, constellations: { Mavuika: 6 } },
        }
      })
      return { found: [listed('Mavuika Q', 1100)], played: 0 } as never
    })
    expect(await search(team)).toMatchObject({ isNew: true, hasRun: false })
    expect(taken()).toEqual([['Mavuika Q', undefined]])
  })
})

describe('tryVersionRotation', () => {
  const lastRun = ({ database, teamId }: Team, dps: number) =>
    database.teamKqmResults.setSummary(teamId, {
      savedAt: 1,
      members: ['Mavuika', 'Bennett'],
      total: dps * 20,
      memberTotals: {},
      gear: {},
      rotationTime: 20,
      settings: '',
      rotation: '',
    })
  const tries = ({ database, teamId }: Team, text: string) =>
    tryVersionRotation({ database, ...site }, teamId, { text }, token())

  it('takes another’s rotation only where it beats the last run', async () => {
    const team = makeTeam()
    lastRun(team, 1000)
    const looked = builds({ 'Mavuika Q': 1050, 'Mavuika E': 990 })
    expect(await tries(team, 'Mavuika E')).toBeUndefined()
    expect(await tries(team, OWN)).toBeUndefined()
    expect(await tries(team, 'Mavuika N9')).toBeUndefined()
    expect(await tries(team, 'Mavuika Q')).toMatchObject({ isNew: true })
    expect(looked()).toEqual(['Mavuika E', 'Mavuika N9', 'Mavuika Q'])
    expect(taken()).toEqual([['Mavuika Q', 'full']])
  })

  it('does nothing for a team without a run to compare with', async () => {
    const team = makeTeam()
    builds({ 'Mavuika Q': 1050 })
    expect(await tries(team, 'Mavuika Q')).toBeUndefined()
    expect(kqmBuilds).not.toHaveBeenCalled()
  })
})
