// @vitest-environment jsdom

import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  TeamOptMemberOptions,
  TeamOptPicks,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
} from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changedMembers, defaultBuildNameFormat, equipChanges } from './apply'
import {
  readAutoRankEquipment,
  setAutoRankEquipment,
} from './autoRankEquipment'
import { createLive } from './livePick'
import {
  readSavedBuildNameFormat,
  setSavedBuildNameFormat,
} from './savedBuildNameFormat'
import { TeamOptInspector } from './TeamOptInspector'
import { TeamOptResults } from './TeamOptResults'
import { GearRankingControls, TeamOptTopBuilds } from './TeamOptTopBuilds'

const ER_FILTER = JSON.stringify(['basic', 'enerRech_'])

const weaponsById: Record<string, ICachedWeapon> = {
  w_wgs: {
    id: 'w_wgs',
    key: 'WolfsGravestone',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'Sandrone',
    lock: false,
  },
  w_fav: {
    id: 'w_fav',
    key: 'FavoniusSword',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: 'Furina',
    lock: false,
  },
  w_pjc: {
    id: 'w_pjc',
    key: 'PrimordialJadeCutter',
    level: 90,
    ascension: 6,
    refinement: 2,
    location: 'Furina',
    lock: false,
  },
  w_rain: {
    id: 'w_rain',
    key: 'Rainslasher',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: '',
    lock: false,
  },
}

let optConfigEntries: [string, { statFilters: StatFilters }][] = []
let charLevels: Partial<Record<CharacterKey, number>> = {}
let buildTcs: Record<string, object> = {}

const mockDatabase = {
  arts: {
    get: (id = '') => {
      const key = id.split(':')[0] as ArtifactSetKey
      return allArtifactSetKeys.includes(key)
        ? { id, setKey: key, mainStatKey: 'critRate_' }
        : undefined
    },
  },
  chars: {
    get: (ck: CharacterKey) => ({
      constellation: ck === 'Furina' ? 2 : 0,
      level: charLevels[ck],
      ascension: 6,
    }),
  },
  weapons: {
    get: (id: string) => weaponsById[id],
  },
  buildTcs: { get: (id: string) => buildTcs[id] },
  optConfigs: {
    get: (id: string) =>
      optConfigEntries.find(([k]) => k === id)?.[1] ?? undefined,
  },
  teams: { get: () => undefined },
  teamChars: { get: () => undefined },
}

vi.mock('@genshin-optimizer/common/database-ui', () => ({
  useDataManagerEntries: () => optConfigEntries,
  useDataManagerValues: () => [],
}))
let mockTeam: object = { name: 'Abyss Team' }
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => mockDatabase,
  useDBMeta: () => ({ gender: 'F' }),
  useTeam: (_: string, pick?: (team: object) => unknown) => {
    return pick ? pick(mockTeam) : mockTeam
  },
}))
let liveTeamOpt = initTeamOpt()
const mockSetTeamOpt = vi.fn()
vi.mock('./useTeamOpt', () => ({
  useTeamOpt: () => [liveTeamOpt, mockSetTeamOpt],
}))
const mockSaveTeamResult = vi.fn()
vi.mock('./apply', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  changedMembers: vi.fn(() => ['Sandrone']),
  saveTargets: () => [
    {
      characterKey: 'Sandrone',
      teamCharId: 'teamchar_sandrone',
      updatable: false,
      teamMade: false,
    },
  ],
  equipChanges: vi.fn(() => []),
  equipTeamResult: vi.fn(),
  saveTeamResult: (...args: unknown[]) => mockSaveTeamResult(...args),
  undoTeamEquip: vi.fn(),
}))
vi.mock('./ResultDetails', () => ({
  MemberDamagePanel: () => null,
  MemberDetails: () => null,
  useResultDetails: () => undefined,
}))
vi.mock('../Benchmark/GearRatingProvider', () => ({
  GearRatingProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./TeamCardButton', () => ({
  TeamCardButton: () => <button type="button">Team card</button>,
}))
vi.mock('./MemberAvatar', () => ({
  MemberAvatar: ({ characterKey }: { characterKey: string }) => (
    <span data-avatar={characterKey} />
  ),
}))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ArtifactDetails: ({ art }: { art: { id: string } }) => <span>{art.id}</span>,
  ArtifactSlotName: () => null,
  ArtifactCardPico: () => <span data-art="" />,
  ArtifactSetName: ({ setKey }: { setKey: string }) => <>{setKey}</>,
  ArtifactSetTooltip: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
  WeaponDetails: () => null,
  WeaponName: ({ weaponKey }: { weaponKey: WeaponKey }) => <>{weaponKey}</>,
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      let text =
        typeof options === 'string'
          ? options
          : String(options?.['defaultValue'] ?? key.split('.').at(-1))
      if (typeof options === 'object') {
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      }
      return text
    },
  }),
}))

afterEach(() => {
  cleanup()
  optConfigEntries = []
  charLevels = {}
  buildTcs = {}
  liveTeamOpt = initTeamOpt()
  mockTeam = { name: 'Abyss Team' }
  mockSetTeamOpt.mockReset()
  setAutoRankEquipment(false)
  setSavedBuildNameFormat(defaultBuildNameFormat())
})

const theme = createTheme({ palette: { mode: 'dark' } })

const makeMember = (
  characterKey: CharacterKey,
  weaponId: string
): TeamOptMember =>
  ({
    characterKey,
    weaponId,
    isTc: false,
    artifactIds: {
      flower: undefined,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    },
    teamCharId: `tc_${characterKey}`,
    teamChar: { optConfigId: `opt_${characterKey}` },
    loadoutDatum: { buildType: 'equipped' },
  }) as unknown as TeamOptMember

const baseMembers = [
  makeMember('Sandrone', 'w_wgs'),
  makeMember('Furina', 'w_fav'),
]

const makeResult = (overrides: Partial<TeamOptResult> = {}): TeamOptResult => ({
  builds: {
    Sandrone: {
      flower: undefined,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    },
    Furina: {
      flower: undefined,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    },
  },
  weapons: { Sandrone: 'w_wgs', Furina: 'w_fav' },
  before: {
    total: 4_000_000,
    members: { Sandrone: 2_500_000, Furina: 1_500_000 },
    attacks: {},
    unmet: {},
  },
  after: {
    total: 5_000_000,
    members: { Sandrone: 3_500_000, Furina: 1_500_000 },
    attacks: {},
    unmet: {},
  },
  rounds: 3,
  optimized: ['Sandrone', 'Furina'],
  ...overrides,
})

it('adds coordinated rows to the existing 50 Top builds and ranks by replay DPS', () => {
  const baseline = makeResult()
  const coordinated = {
    changed: baseline.optimized,
    builds: baseline.builds,
    weapons: baseline.weapons,
    after: { ...baseline.after, total: 3_000_000 },
    rotationTime: 10,
  }
  const result = makeResult({
    gearComparisons: [coordinated],
    options: {
      Sandrone: {
        best: baseline.after.total,
        weapons: [],
        sets: allArtifactSetKeys.slice(0, 51).map((set, i) => ({
          set,
          value: baseline.after.total - (i + 1) * 1000,
          weaponId: 'w_wgs',
          artifactIds: { flower: `${set}:flower`, plume: `${set}:plume` },
        })),
      },
    },
  })
  const onCompare = vi.fn()
  render(
    <ThemeProvider theme={theme}>
      <TeamOptTopBuilds
        members={baseline.optimized}
        result={result}
        picks={{}}
        rotationTime={20}
        onPick={vi.fn()}
        onCompare={onCompare}
      />
    </ThemeProvider>
  )
  const list = within(screen.getByRole('region', { name: 'Top builds' }))
  expect(list.getByRole('button', { name: /^Rank 1.*300,000/ })).toBeTruthy()
  fireEvent.click(list.getByRole('button', { name: 'Show top 51' }))
  const rows = within(
    screen.getByRole('dialog', { name: 'Top builds' })
  ).getAllByRole('button', { name: /^Rank \d/ })
  expect(rows).toHaveLength(51)
  expect(rows[50].getAttribute('aria-label')).toMatch('247,550')
  fireEvent.click(rows[0])
  expect(onCompare).toHaveBeenCalledWith(coordinated)
})

it('lists the same weapons and sets once, by the best team found with them, and the one picked', () => {
  const baseline = makeResult()
  const pieces = {
    flower: 'Gambler:flower',
    plume: 'Gambler:plume',
    sands: undefined,
    goblet: undefined,
    circlet: undefined,
  }
  const played = (total: number, plume = pieces.plume) => ({
    changed: ['Sandrone' as const],
    builds: { ...baseline.builds, Sandrone: { ...pieces, plume } },
    weapons: { ...baseline.weapons, Sandrone: 'w_rain' },
    after: { ...baseline.after, total },
    rotationTime: 20,
  })
  const first = played(4_940_000)
  const better = played(4_960_000, 'Gambler:plume:2')
  const ranks = (
    props: Partial<Parameters<typeof TeamOptTopBuilds>[0]> = {}
  ) => {
    render(
      <ThemeProvider theme={theme}>
        <TeamOptTopBuilds
          members={baseline.optimized}
          result={makeResult({
            options: {
              Sandrone: {
                best: baseline.after.total,
                weapons: [
                  { weaponId: 'w_wgs', value: baseline.after.total },
                  { weaponId: 'w_rain', value: 4_900_000, artifactIds: pieces },
                ],
                sets: [],
              },
            },
            gearComparisons: [first, better],
          })}
          picks={{}}
          rotationTime={20}
          onPick={vi.fn()}
          onCompare={vi.fn()}
          {...props}
        />
      </ThemeProvider>
    )
    const labels = within(screen.getByRole('region', { name: 'Top builds' }))
      .getAllByRole('button', { name: /^Rank \d/ })
      .map((row) => row.getAttribute('aria-label')?.match(/: ([\d,]+)/)?.[1])
    cleanup()
    return labels
  }
  expect(ranks()).toEqual(['250,000', '248,000'])
  expect(ranks({ picks: { Sandrone: { weaponId: 'w_rain' } } })).toEqual([
    '250,000',
    '248,000',
    '245,000',
  ])
  expect(ranks({ comparison: first })).toEqual([
    '250,000',
    '248,000',
    '247,000',
  ])
})

it('shows the picked row with the team’s own figures, ranked by them, not the run’s estimate', () => {
  const baseline = makeResult()
  const pieces = {
    flower: 'Gambler:flower',
    plume: 'Gambler:plume',
    sands: undefined,
    goblet: undefined,
    circlet: undefined,
  }
  const result = makeResult({
    options: {
      Sandrone: {
        best: baseline.after.total,
        weapons: [
          { weaponId: 'w_wgs', value: baseline.after.total },
          { weaponId: 'w_rain', value: 4_990_000, artifactIds: pieces },
        ],
        sets: [],
      },
    },
  })
  const view = (weaponId: string): TeamOptPickView => ({
    builds: { ...baseline.builds, Sandrone: pieces },
    weapons: { ...baseline.weapons, Sandrone: weaponId },
    after: { ...baseline.after, total: 5_100_000 },
    rotationTime: 20,
  })
  const ranks = (shown: TeamOptPickView) => {
    render(
      <ThemeProvider theme={theme}>
        <TeamOptTopBuilds
          members={baseline.optimized}
          result={result}
          picks={{ Sandrone: { weaponId: 'w_rain' } }}
          shown={shown}
          rotationTime={20}
          onPick={vi.fn()}
          onCompare={vi.fn()}
        />
      </ThemeProvider>
    )
    const labels = within(screen.getByRole('region', { name: 'Top builds' }))
      .getAllByRole('button', { name: /^Rank \d/ })
      .map((row) => row.getAttribute('aria-label'))
    cleanup()
    return labels
  }
  // (250,000 DPS the run's; Rainslasher ranked under it at 249,500, 255,000 once played)
  expect(ranks(view('w_rain'))).toEqual([
    expect.stringMatching(/^Rank 1: 255,000/),
    expect.stringMatching(/^Rank 2: 250,000/),
  ])
  // (the figures of an earlier pick, the page's view a step behind: the estimate stays)
  expect(ranks(view('w_wgs'))).toEqual([
    expect.stringMatching(/^Rank 1: 250,000/),
    expect.stringMatching(/^Rank 2: 249,500/),
  ])
})

it('marks a set’s row only while its own build is shown, not another build in that set', () => {
  const pieces = (goblet: string) => ({
    flower: 'Gambler:flower',
    plume: 'Gambler:plume',
    sands: 'Gambler:sands',
    goblet,
    circlet: 'Gambler:circlet',
  })
  const baseline = makeResult()
  const found = pieces('Gambler:goblet')
  const result = makeResult({
    options: {
      Sandrone: {
        best: baseline.after.total,
        weapons: [],
        sets: [
          {
            set: 'Gambler',
            weaponId: 'w_wgs',
            value: 4_900_000,
            artifactIds: found,
          },
        ],
      },
    },
  })
  const row = (artifactIds: ReturnType<typeof pieces> | undefined) => {
    render(
      <ThemeProvider theme={theme}>
        <TeamOptTopBuilds
          members={baseline.optimized}
          result={result}
          picks={{
            Sandrone: { weaponId: 'w_wgs', set: 'Gambler', artifactIds },
          }}
          shown={{
            builds: { ...baseline.builds, Sandrone: artifactIds ?? found },
            weapons: baseline.weapons,
            after: { ...baseline.after, total: 4_800_000 },
            rotationTime: 20,
          }}
          rotationTime={20}
          onPick={vi.fn()}
          onCompare={vi.fn()}
        />
      </ThemeProvider>
    )
    const [, second] = within(
      screen.getByRole('region', { name: 'Top builds' })
    ).getAllByRole('button', { name: /^Rank \d/ })
    const shown = {
      label: second.getAttribute('aria-label'),
      current: second.getAttribute('aria-pressed'),
    }
    cleanup()
    return shown
  }
  const own = {
    label: expect.stringMatching(/^Rank 2: 240,000/),
    current: 'true',
  }
  expect(row(undefined)).toEqual(own)
  expect(row(found)).toEqual(own)
  expect(row(pieces('Instructor:goblet'))).toEqual({
    label: expect.stringMatching(/^Rank 2: 245,000/),
    current: 'false',
  })
})

describe('the equipment rankings while a ranking runs', () => {
  const pieces = (set: string) => ({
    flower: `${set}:flower`,
    plume: `${set}:plume`,
    sands: `${set}:sands`,
    goblet: `${set}:goblet`,
    circlet: `${set}:circlet`,
  })
  const ranked = (
    weapons: { weaponId: string; value: number }[],
    rankedMembers: CharacterKey[]
  ) =>
    makeResult({
      rankedMembers,
      options: {
        Sandrone: {
          best: 5_000_000,
          weapons: weapons.map((w) => ({
            ...w,
            artifactIds: pieces('Gambler'),
          })),
          sets: [
            {
              set: 'Gambler',
              weaponId: 'w_wgs',
              value: 5_000_000,
              artifactIds: pieces('Gambler'),
            },
            {
              set: 'Instructor',
              weaponId: 'w_wgs',
              value: 4_900_000,
              artifactIds: pieces('Instructor'),
            },
          ],
        },
      },
    })
  const inspect = (result: TeamOptResult, optionsRunning: boolean) =>
    render(
      <ThemeProvider theme={theme}>
        <TeamOptInspector
          characterKey="Sandrone"
          total={createLive<number | undefined>(undefined)}
          result={result}
          optionsRunning={optionsRunning}
          session={async () => undefined}
          picks={{}}
          onPicks={vi.fn()}
          view={undefined}
          onView={vi.fn()}
          rotationTime={20}
        />
      </ThemeProvider>
    )
  const weaponsColumn = () =>
    within(screen.getByRole('region', { name: 'Weapons' }))
  const tickMore = /tick more in the run’s weapons/

  it('says the weapons are still being ranked, not to tick more, while only the sets are in', () => {
    inspect(ranked([], []), true)
    expect(weaponsColumn().getByText('Ranking weapons…')).toBeTruthy()
    expect(weaponsColumn().getByRole('progressbar')).toBeTruthy()
    expect(screen.queryByText(tickMore)).toBeNull()
    // (the sets ranked already)
    expect(
      within(
        screen.getByRole('region', { name: 'Artifact sets' })
      ).getAllByRole('button', { name: /Instructor/ }).length
    ).toBeGreaterThan(0)
  })
  it('lists the weapons once ranked', () => {
    inspect(
      ranked(
        [
          { weaponId: 'w_wgs', value: 5_000_000 },
          { weaponId: 'w_rain', value: 4_800_000 },
        ],
        ['Sandrone']
      ),
      false
    )
    expect(weaponsColumn().queryByText('Ranking weapons…')).toBeNull()
    expect(weaponsColumn().getByText('Rainslasher')).toBeTruthy()
    expect(screen.queryByText(tickMore)).toBeNull()
  })
  it('suggests ticking more weapons only when a finished ranking found none', () => {
    inspect(ranked([], ['Sandrone']), false)
    expect(weaponsColumn().getByText(tickMore)).toBeTruthy()
  })
  it('says the weapons were not ranked when the ranking stopped before them', () => {
    inspect(ranked([], []), false)
    expect(
      weaponsColumn().getByText(
        'Weapons not ranked: the ranking stopped before them.'
      )
    ).toBeTruthy()
    expect(screen.queryByText(tickMore)).toBeNull()
  })
})

describe('one Rank equipment action on a result', () => {
  const rankAction = { name: /^Rank equipment$/ }
  const autoRank = { name: /Auto-rank/ }
  const page = (onShowRankings?: () => void) =>
    render(
      <ThemeProvider theme={theme}>
        <TeamOptInspector
          characterKey="Sandrone"
          total={createLive<number | undefined>(undefined)}
          result={makeResult()}
          optionsRunning={false}
          onRank={vi.fn()}
          session={async () => undefined}
          picks={{}}
          onPicks={vi.fn()}
          view={undefined}
          onView={vi.fn()}
          rotationTime={20}
        />
        <TeamOptTopBuilds
          members={['Sandrone', 'Furina']}
          result={makeResult()}
          picks={{}}
          rotationTime={20}
          ranking={{
            done: 0,
            total: 2,
            running: false,
            onStart: vi.fn(),
            onStop: vi.fn(),
            onShowRankings,
          }}
          onPick={vi.fn()}
          onCompare={vi.fn()}
        />
      </ThemeProvider>
    )

  it('is in the member’s Equipment rankings, Top builds linking to it', () => {
    const onShowRankings = vi.fn()
    page(onShowRankings)
    expect(screen.getAllByRole('button', rankAction)).toHaveLength(1)
    expect(screen.getAllByRole('checkbox', autoRank)).toHaveLength(1)
    const topBuilds = within(screen.getByRole('region', { name: 'Top builds' }))
    expect(topBuilds.queryByRole('button', rankAction)).toBeNull()
    expect(topBuilds.queryByRole('checkbox', autoRank)).toBeNull()
    fireEvent.click(
      topBuilds.getByRole('button', { name: 'Rank in Equipment rankings' })
    )
    expect(onShowRankings).toHaveBeenCalledTimes(1)
  })
  it('keeps Top builds’ own action when the member’s rankings offer none', () => {
    page(undefined)
    const topBuilds = within(screen.getByRole('region', { name: 'Top builds' }))
    expect(topBuilds.getByRole('button', rankAction)).toBeTruthy()
  })
  it('keeps Stop in Top builds while ranking', () => {
    render(
      <ThemeProvider theme={theme}>
        <GearRankingControls
          done={0}
          total={2}
          running
          standalone
          onStart={vi.fn()}
          onStop={vi.fn()}
          onShowRankings={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(screen.getByRole('button', { name: 'Stop ranking' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /Equipment rankings/ })
    ).toBeNull()
  })
})

describe('a ranking where only the picked equipment qualifies', () => {
  const pieces = (set: string) => ({
    flower: `${set}:flower`,
    plume: `${set}:plume`,
    sands: `${set}:sands`,
    goblet: `${set}:goblet`,
    circlet: `${set}:circlet`,
  })
  const inspect = (
    weapons: string[],
    sets: string[],
    weaponsChosen: boolean
  ) => {
    const result = makeResult({
      builds: { ...makeResult().builds, Sandrone: pieces('Instructor') },
      rankedMembers: ['Sandrone'],
      options: {
        Sandrone: {
          best: 5_000_000,
          weapons: weapons.map((weaponId, i) => ({
            weaponId,
            value: 5_000_000 - i * 100_000,
            artifactIds: pieces('Instructor'),
          })),
          sets: sets.map((set, i) => ({
            set,
            weaponId: 'w_wgs',
            value: 5_000_000 - i * 100_000,
            artifactIds: pieces(set),
          })),
        },
      },
    })
    render(
      <ThemeProvider theme={theme}>
        <TeamOptInspector
          characterKey="Sandrone"
          total={createLive<number | undefined>(undefined)}
          result={result}
          optionsRunning={false}
          session={async () => undefined}
          picks={{}}
          onPicks={vi.fn()}
          view={undefined}
          onView={vi.fn()}
          rotationTime={20}
          weaponsChosen={weaponsChosen}
        />
      </ThemeProvider>
    )
  }
  const column = (name: string) => within(screen.getByRole('region', { name }))
  const ownWeaponOnly = /Only its own weapon was compared/
  const noSets = /No other artifact sets were compared/

  it('says why under the picked row', () => {
    inspect(['w_wgs'], ['Instructor'], false)
    expect(column('Weapons').getByText('WolfsGravestone')).toBeTruthy()
    expect(column('Weapons').getByText(ownWeaponOnly)).toBeTruthy()
    expect(column('Artifact sets').getByText(noSets)).toBeTruthy()
  })
  it('asks to tick more weapons when the run chose weapons', () => {
    inspect(['w_wgs'], ['Instructor'], true)
    expect(
      column('Weapons').getByText(/tick more in the run’s weapons/)
    ).toBeTruthy()
  })
  it('says nothing more when there are alternatives', () => {
    inspect(['w_wgs', 'w_rain'], ['Instructor', 'Gambler'], false)
    expect(column('Weapons').getByText('Rainslasher')).toBeTruthy()
    expect(screen.queryByText(ownWeaponOnly)).toBeNull()
    expect(screen.queryByText(noSets)).toBeNull()
  })
})

describe('equipment picked that no build can meet the minimums with', () => {
  const pickWith = async (session: TeamOptSession | undefined) => {
    const onView = vi.fn()
    render(
      <ThemeProvider theme={theme}>
        <TeamOptInspector
          characterKey="Sandrone"
          total={createLive<number | undefined>(undefined)}
          result={makeResult()}
          optionsRunning={false}
          session={async () => session}
          picks={{ Sandrone: { weaponId: 'w_rain' } }}
          onPicks={vi.fn()}
          view={undefined}
          onView={onView}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    await waitFor(() => expect(onView).toHaveBeenCalledWith(undefined, true))
  }
  const none: TeamOptSession = {
    best: 1,
    pick: async () => undefined,
    rankings: async () => undefined,
  }

  it('says so, over the run’s own team', async () => {
    await pickWith(none)
    expect(screen.getByText('Requirements unmet')).toBeTruthy()
  })
  it('does not when the team could not be opened at all', async () => {
    await pickWith(undefined)
    expect(screen.queryByText('Requirements unmet')).toBeNull()
  })
})

// (player idea: another build of the same set can rank between the best one and the next set)
describe('the other builds in the sets a member has', () => {
  const pieces = (goblet: string) => ({
    flower: 'Instructor:flower',
    plume: 'Instructor:plume',
    sands: 'Instructor:sands',
    goblet,
    circlet: 'Instructor:circlet',
  })
  const best = pieces('Instructor:goblet')
  const other = pieces('Gambler:goblet')
  const inspect = ({
    sameSets = [
      { weaponId: 'w_wgs', value: 5_000_000, artifactIds: best },
      { weaponId: 'w_wgs', value: 4_950_000, artifactIds: other },
    ],
    picks = {},
    view,
  }: {
    sameSets?: TeamOptMemberOptions['sameSets'] | null
    picks?: TeamOptPicks
    view?: TeamOptPickView
  } = {}) => {
    const onPicks = vi.fn()
    const result = makeResult({
      builds: { ...makeResult().builds, Sandrone: best },
      rankedMembers: ['Sandrone'],
      options: {
        Sandrone: {
          best: 5_000_000,
          weapons: [
            { weaponId: 'w_wgs', value: 5_000_000, artifactIds: best },
            { weaponId: 'w_rain', value: 4_700_000, artifactIds: best },
          ],
          sets: [
            {
              set: 'Instructor',
              weaponId: 'w_wgs',
              value: 5_000_000,
              artifactIds: best,
            },
            {
              set: 'Gambler',
              weaponId: 'w_wgs',
              value: 4_500_000,
              artifactIds: pieces('Gambler:goblet'),
            },
          ],
          ...(sameSets && { sameSets }),
        },
      },
    })
    render(
      <ThemeProvider theme={theme}>
        <TeamOptInspector
          characterKey="Sandrone"
          total={createLive<number | undefined>(undefined)}
          result={result}
          optionsRunning={false}
          session={async () => undefined}
          picks={picks}
          onPicks={onPicks}
          view={view}
          onView={vi.fn()}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    return onPicks
  }
  const column = (name = 'Artifact sets') =>
    within(screen.getByRole('region', { name }))
  const rows = () =>
    column()
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-pressed'))
  const byPieces = () =>
    fireEvent.click(column().getByRole('radio', { name: 'Pieces' }))

  it('are behind the sets, each by the pieces it has instead', () => {
    inspect()
    expect(rows()).toHaveLength(2)
    expect(column().queryByText('Goblet')).toBeNull()
    byPieces()
    expect(rows().map((r) => r.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ])
    expect(within(rows()[1]).getByText('Goblet')).toBeTruthy()
    expect(within(rows()[0]).queryByText('Goblet')).toBeNull()
  })
  it('are picked by their very pieces', async () => {
    const onPicks = inspect()
    byPieces()
    fireEvent.click(rows()[1])
    await waitFor(() =>
      expect(onPicks).toHaveBeenCalledWith({
        Sandrone: { weaponId: 'w_wgs', artifactIds: other },
      })
    )
  })
  it('show the picked row’s own estimate until its team is played', () => {
    inspect()
    byPieces()
    fireEvent.click(rows()[1])
    expect(rows().map((r) => r.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
    ])
    expect(rows()[0].textContent).toContain('100.0%')
    expect(rows()[1].textContent).toContain('99.0%')
  })
  it('go back to the result by its own row', async () => {
    const onPicks = inspect()
    byPieces()
    fireEvent.click(rows()[0])
    await waitFor(() => expect(onPicks).toHaveBeenCalledWith({}))
  })
  it('keep their own figures on the way back, the page still at the last pick', () => {
    const baseline = makeResult()
    inspect({
      view: {
        builds: { ...baseline.builds, Sandrone: other },
        weapons: baseline.weapons,
        after: { ...baseline.after, total: 4_950_000 },
        rotationTime: 20,
      },
    })
    byPieces()
    expect(rows().map((r) => r.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ])
    expect(rows()[1].textContent).toContain('99.0%')
    expect(within(rows()[1]).getByText('Goblet')).toBeTruthy()
  })
  it('are left for the best build when a weapon or a set is picked after', async () => {
    const onPicks = inspect()
    byPieces()
    fireEvent.click(rows()[1])
    fireEvent.click(
      column('Weapons').getByRole('button', { name: /Rainslasher/ })
    )
    await waitFor(() =>
      expect(onPicks).toHaveBeenLastCalledWith({
        Sandrone: { weaponId: 'w_rain' },
      })
    )
  })
  it('are said to be none when only the build shown has the sets', () => {
    inspect({
      sameSets: [{ weaponId: 'w_wgs', value: 5_000_000, artifactIds: best }],
    })
    byPieces()
    expect(rows()).toHaveLength(1)
    expect(
      column().getByText(/No other build of your free artifacts/)
    ).toBeTruthy()
  })
  it('are not offered on a result ranked before they were', () => {
    inspect({ sameSets: null })
    expect(rows()).toHaveLength(2)
    expect(column().queryByRole('radio', { name: 'Pieces' })).toBeNull()
  })
})

it('names its DPS as the one after leveling while it takes that, whoever picked its gear', () => {
  const card = (leveling?: { count: number; total?: number }) => (
    <ThemeProvider theme={theme}>
      <TeamOptResults
        buffs={[]}
        teamId="team_1"
        members={baseMembers}
        result={makeResult()}
        seconds={15}
        runTeamOpt={initTeamOpt()}
        leveling={leveling}
        picked
        rotationTime={20}
        teamData={undefined}
        onDiscard={vi.fn()}
      />
    </ThemeProvider>
  )
  const { rerender } = render(card({ count: 3, total: 1_000_000 }))
  expect(screen.getByText('DPS once leveled')).toBeTruthy()
  expect(screen.getByText('As they are now: 50,000 DPS')).toBeTruthy()
  rerender(card())
  expect(screen.queryByText('DPS once leveled')).toBeNull()
  expect(screen.queryByText(/Artifacts to level/)).toBeNull()
})

// (player idea: a picture of the result shows who is not at level 90)
it('shows each member’s level beside its constellation, one below 90 marked', () => {
  charLevels = { Sandrone: 80, Furina: 90 }
  render(
    <ThemeProvider theme={theme}>
      <TeamOptResults
        buffs={[]}
        teamId="team_1"
        members={baseMembers}
        result={makeResult()}
        seconds={15}
        runTeamOpt={initTeamOpt()}
        rotationTime={20}
        teamData={undefined}
        onDiscard={vi.fn()}
      />
    </ThemeProvider>
  )
  const badges = screen
    .getAllByText('Lv.')
    .map((label) => label.parentElement!.textContent)
  expect(badges).toEqual(expect.arrayContaining(['Lv.80', 'Lv.90']))
  // (its own tone: a style of its own)
  const badge = (level: string) =>
    screen
      .getAllByText('Lv.')
      .find((label) => label.parentElement!.textContent!.endsWith(level))!
      .parentElement!
  expect(badge('80').className).not.toBe(badge('90').className)
})

function comparisonCard(
  members: TeamOptMember[],
  result: TeamOptResult,
  stale?: boolean | 'gear'
) {
  return (
    <ThemeProvider theme={theme}>
      <TeamOptResults
        buffs={[]}
        teamId="team_1"
        members={members}
        result={result}
        stale={stale}
        seconds={15}
        runTeamOpt={initTeamOpt()}
        rotationTime={20}
        teamData={undefined}
        onDiscard={vi.fn()}
      />
    </ThemeProvider>
  )
}

it('⊘ on an artifact puts an excluded list that was off to use again, and Undo switches it off again', () => {
  liveTeamOpt = {
    ...initTeamOpt(),
    excludedArts: ['Instructor:flower', 'Gambler:plume'],
    excludedArtsOff: true,
  }
  const before = structuredClone(liveTeamOpt)
  const result = makeResult()
  result.builds.Furina!.flower = 'Instructor:flower'
  render(comparisonCard(baseMembers, result))
  // (on the list, but the list is off: not shown as excluded)
  expect(screen.queryByRole('button', { name: 'Use it again' })).toBeNull()
  fireEvent.click(
    screen.getByRole('button', {
      name: "Exclude from this team's optimization",
    })
  )
  const teamOpt = structuredClone(liveTeamOpt)
  mockSetTeamOpt.mock.calls.at(-1)![0](teamOpt)
  expect(teamOpt.excludedArts).toEqual(['Instructor:flower', 'Gambler:plume'])
  expect(teamOpt.excludedArtsOff).toBeUndefined()
  expect(screen.getByText(/Excluded artifacts is on again/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  mockSetTeamOpt.mock.calls.at(-1)![0](teamOpt)
  expect(teamOpt).toEqual(before)
})

it('shows the outgoing artifact’s destination in the displayed team only', async () => {
  const outgoing = 'Gambler:flower'
  const owner = makeMember('Sandrone', 'w_wgs')
  owner.artifactIds.flower = outgoing
  const members = [owner, baseMembers[1]]
  const result = makeResult({ optimized: ['Sandrone'] })
  result.builds.Sandrone!.flower = 'Instructor:flower'
  result.builds.Furina!.flower = outgoing
  const { rerender } = render(comparisonCard(members, result))
  fireEvent.click(screen.getByText('Compare with equipped'))
  fireEvent.mouseOver(screen.getByText('Compare artifact').parentElement!)
  const tooltip = await screen.findByRole('tooltip')
  expect(within(tooltip).getByText('Equipped')).toBeTruthy()
  expect(
    within(tooltip).getByText('Goes to Furina').parentElement?.textContent
  ).toContain(outgoing)
  const other = makeResult({ optimized: ['Sandrone'] })
  other.builds.Sandrone = result.builds.Sandrone
  rerender(comparisonCard(members, other))
  expect(await screen.findByText('Not used in this team')).toBeTruthy()
  expect(screen.queryByText('Goes to Furina')).toBeNull()
})

it.each([
  'artifact',
  'weapon',
])('compares a saved %s with the current build', async (item) => {
  const member = makeMember('Furina', 'w_fav')
  member.loadoutDatum.buildType = 'real'
  const result = makeResult()
  if (item === 'artifact') {
    member.artifactIds.flower = 'Gambler:flower'
    result.builds.Furina!.flower = 'Instructor:flower'
  } else result.weapons.Furina = 'w_pjc'
  render(comparisonCard([baseMembers[0], member], result))
  fireEvent.click(screen.getByText('Compare with current builds'))
  const target =
    item === 'artifact'
      ? screen.getByText('Compare artifact').parentElement!
      : screen.getByLabelText('Compare weapons')
  fireEvent.mouseOver(target)
  const tooltip = within(await screen.findByRole('tooltip'))
  expect(tooltip.getByText('Current build')).toBeTruthy()
  expect(tooltip.queryByText('Equipped')).toBeNull()
})

it('keeps the result card visible when a selected artifact is missing', () => {
  const result = makeResult()
  result.builds.Sandrone!.flower = 'deleted'
  render(comparisonCard(baseMembers, result, 'gear'))
  expect(screen.getByText('Gear changed')).toBeTruthy()
  fireEvent.click(screen.getByText('Compare with equipped'))
  expect(screen.getByText('Compare artifact')).toBeTruthy()
})

it('identifies gear changes separately from earlier settings and shows a limited search', async () => {
  render(
    comparisonCard(baseMembers, makeResult({ finalCheckLimited: true }), 'gear')
  )
  expect(screen.queryByText('Earlier settings')).toBeNull()
  expect(screen.getByText('Upgrade limit reached')).toBeTruthy()
  fireEvent.mouseOver(screen.getByText('Gear changed'))
  expect((await screen.findByRole('tooltip')).textContent).toContain(
    'Gear changed since this run'
  )
})

describe('a greyed-out Equip says why', () => {
  const equip = () => screen.getByRole('button', { name: 'Equip' })
  const reason = async () => {
    fireEvent.mouseOver(equip().parentElement!)
    return (await screen.findByRole('tooltip')).textContent
  }
  afterEach(() => {
    vi.mocked(changedMembers).mockImplementation(() => ['Sandrone'] as never)
    vi.mocked(equipChanges).mockImplementation(() => [])
  })

  it('after a gear change', async () => {
    render(comparisonCard(baseMembers, makeResult(), 'gear'))
    expect(equip()).toHaveProperty('disabled', true)
    expect(await reason()).toContain('Gear changed since this run')
  })

  it('after a settings change', async () => {
    render(comparisonCard(baseMembers, makeResult(), true))
    expect(equip()).toHaveProperty('disabled', true)
    expect(await reason()).toContain('Settings changed since this run')
  })

  it('when the characters already wear the builds', async () => {
    vi.mocked(changedMembers).mockImplementation(() => [])
    render(comparisonCard(baseMembers, makeResult()))
    expect(equip()).toHaveProperty('disabled', true)
    expect(await reason()).toContain('already wear these builds')
  })

  it('when the only change is a weapon another member keeps', async () => {
    render(comparisonCard(baseMembers, makeResult()))
    expect(equip()).toHaveProperty('disabled', true)
    expect(await reason()).toContain('a weapon another member keeps')
  })

  it('has nothing to explain when there is gear to equip', async () => {
    vi.mocked(equipChanges).mockImplementation(
      () => [{ ...baseMembers[0], build: {}, weaponId: 'w_wgs' }] as never
    )
    render(comparisonCard(baseMembers, makeResult()))
    expect(equip()).toHaveProperty('disabled', false)
    fireEvent.mouseOver(equip().parentElement!)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('TeamOptResults ER requirement display', () => {
  it('shows each character’s calculated ER requirement (including 100% when burst is unused)', () => {
    const calc = defaultEnergyCalculator(['Sandrone', 'Furina'], 20)
    calc.members.Sandrone!.burstEvery = 0
    calc.members.Furina!.burstEvery = 1
    calc.members.Furina!.favoniusProcs = 1
    const runTeamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      energyCalculator: calc,
    }
    render(
      <ThemeProvider theme={theme}>
        <TeamOptResults
          buffs={[]}
          teamId="team_1"
          members={baseMembers}
          result={makeResult()}
          seconds={15}
          runTeamOpt={runTeamOpt}
          rotationTime={20}
          teamData={undefined}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>
    )
    // Sandrone (burst unused) needs ER 100%
    expect(screen.getByText('ER ≥100%')).toBeTruthy()
    // Furina shows her calculated ER requirement above 100%
    expect(screen.getAllByText(/^ER ≥\d+(\.\d)?%$/).length).toBe(2)
  })

  it('counts the Favonius weapon of a theorycraft build as one worn', async () => {
    const energyCalculator = defaultEnergyCalculator(['Sandrone', 'Furina'], 20)
    energyCalculator.members.Furina!.favoniusProcs = 2
    const { id: _id, ...weapon } = weaponsById['w_fav']
    buildTcs = { tc_build: { weapon } }
    const onTc = {
      ...baseMembers[1],
      weaponId: 'invalid',
      isTc: true,
      loadoutDatum: { buildType: 'tc', buildTcId: 'tc_build' },
    } as unknown as TeamOptMember
    const needs = async (furina: TeamOptMember, weapons: object) => {
      render(
        <ThemeProvider theme={theme}>
          <TeamOptResults
            buffs={[]}
            teamId="team_1"
            members={[baseMembers[0], furina]}
            result={makeResult({ weapons })}
            seconds={15}
            runTeamOpt={{
              ...initTeamOpt(),
              energySource: 'calculator',
              energyCalculator,
            }}
            rotationTime={20}
            teamData={undefined}
            onDiscard={vi.fn()}
          />
        </ThemeProvider>
      )
      const shown = screen
        .getAllByText(/^ER ≥/)
        .map(({ textContent }) => textContent)
      fireEvent.mouseOver(screen.getAllByText(/^ER ≥/)[1])
      const { textContent } = await screen.findByRole('tooltip')
      cleanup()
      return [...shown, textContent]
    }
    const worn = await needs(baseMembers[1], {
      Sandrone: 'w_wgs',
      Furina: 'w_fav',
    })
    expect(worn[2]).toMatch(/Lowered .*Favonius/)
    expect(await needs(onTc, { Sandrone: 'w_wgs' })).toEqual(worn)
  })

  it('shows manual Min ER (with weapon energy relief applied) and "No ER" when unset', () => {
    optConfigEntries = [
      [
        'opt_Furina',
        { statFilters: { [ER_FILTER]: [{ value: 180, disabled: false }] } },
      ],
      ['opt_Sandrone', { statFilters: {} }],
    ]
    const runTeamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'manual',
      weaponEnergy: { w_fav: { Furina: 26 } },
    }
    render(
      <ThemeProvider theme={theme}>
        <TeamOptResults
          buffs={[]}
          teamId="team_1"
          members={baseMembers}
          result={makeResult({
            energy: { Furina: { relief: 26, weaponIds: ['w_fav'] } },
          })}
          seconds={12}
          runTeamOpt={runTeamOpt}
          rotationTime={20}
          teamData={undefined}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>
    )
    // 180% - 26% Favonius relief = 154%
    expect(screen.getByText('ER ≥154%')).toBeTruthy()
    expect(screen.getByText('No ER')).toBeTruthy()
  })

  it('highlights an ER shortfall directly on the member ER pill', () => {
    optConfigEntries = [
      [
        'opt_Furina',
        { statFilters: { [ER_FILTER]: [{ value: 160, disabled: false }] } },
      ],
      ['opt_Sandrone', { statFilters: {} }],
    ]
    const runTeamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'manual',
    }
    render(
      <ThemeProvider theme={theme}>
        <TeamOptResults
          buffs={[]}
          teamId="team_1"
          members={baseMembers}
          result={makeResult({
            after: {
              total: 5_000_000,
              members: { Sandrone: 3_500_000, Furina: 1_500_000 },
              attacks: {},
              unmet: { Furina: [0] },
              shortfalls: {
                Furina: [
                  { path: ['basic', 'enerRech_'], value: 1.482, min: 1.6 },
                ],
              },
            },
          })}
          seconds={12}
          runTeamOpt={runTeamOpt}
          rotationTime={20}
          teamData={undefined}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(screen.getByText('148.2% / 160%')).toBeTruthy()
  })

  it('explains in the Below current tooltip when current builds missed requirements (e.g. Min ER)', async () => {
    render(
      <ThemeProvider theme={theme}>
        <TeamOptResults
          buffs={[]}
          teamId="team_1"
          members={baseMembers}
          result={makeResult({
            before: {
              total: 6_000_000,
              members: { Sandrone: 4_000_000, Furina: 2_000_000 },
              attacks: {},
              unmet: { Furina: [0] },
            },
            after: {
              total: 5_600_000,
              members: { Sandrone: 3_800_000, Furina: 1_800_000 },
              attacks: {},
              unmet: {},
            },
          })}
          seconds={12}
          runTeamOpt={initTeamOpt()}
          rotationTime={20}
          teamData={undefined}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>
    )
    const pill = screen.getByText(/Below current/)
    fireEvent.mouseOver(pill)
    expect(
      await screen.findByText(/it misses their requirements/i)
    ).toBeTruthy()
  })

  describe('current builds that do more than the result but miss a minimum', () => {
    const ER = ['basic', 'enerRech_']
    const show = (
      before: Partial<TeamOptResult['before']>,
      {
        total = 5_600_000,
        ...props
      }: { total?: number; stale?: boolean | 'gear'; runTeamOpt?: TeamOpt } = {}
    ) =>
      render(
        <ThemeProvider theme={theme}>
          <TeamOptResults
            buffs={[]}
            teamId="team_1"
            members={baseMembers}
            result={makeResult({
              before: {
                total: 6_000_000,
                members: { Sandrone: 4_000_000, Furina: 2_000_000 },
                attacks: {},
                unmet: {},
                ...before,
              },
              after: {
                total,
                members: { Sandrone: 3_800_000, Furina: 1_800_000 },
                attacks: {},
                unmet: {},
              },
            })}
            seconds={12}
            runTeamOpt={initTeamOpt()}
            rotationTime={20}
            teamData={undefined}
            onDiscard={vi.fn()}
            {...props}
          />
        </ThemeProvider>
      )
    const pill = () => screen.queryByText(/^Current builds /)?.textContent

    it('says who, what they reach and what they need, without hovering', () => {
      show({
        unmet: { Furina: [0] },
        shortfalls: { Furina: [{ path: ER, value: 1.9179, min: 1.94 }] },
      })
      expect(pill()).toBe('Current builds 300K · Furina ER 191.8%, needs 194%')
    })

    it('never shows a miss as met: what is reached is not rounded up to the minimum', () => {
      show({
        unmet: { Furina: [0] },
        shortfalls: { Furina: [{ path: ER, value: 1.93996, min: 1.94 }] },
      })
      expect(pill()).toBe('Current builds 300K · Furina ER 193.9%, needs 194%')
    })

    it('counts the other members, listed in its tooltip', async () => {
      show({
        unmet: { Sandrone: [0], Furina: [0] },
        shortfalls: {
          Sandrone: [{ path: ER, value: 1.1, min: 1.3 }],
          Furina: [
            { path: ER, value: 1.5, min: 1.6 },
            { path: ['total', 'eleMas'], value: 80, min: 120 },
          ],
        },
      })
      expect(pill()).toBe(
        'Current builds 300K · Sandrone ER 110%, needs 130% +2'
      )
      fireEvent.mouseOver(screen.getByText(/^Current builds /))
      const tip = await screen.findByRole('tooltip')
      expect(tip.textContent).toContain('Furina ER 150%, needs 160%')
      expect(tip.textContent).toContain('80, needs 120')
    })

    it('says that the wait for a Burst is not in their DPS with calculated ER', async () => {
      const shortfalls = { Furina: [{ path: ER, value: 1.5, min: 1.6 }] }
      show(
        { unmet: { Furina: [0] }, shortfalls },
        {
          runTeamOpt: {
            ...initTeamOpt(),
            energySource: 'calculator',
            energyCalculator: defaultEnergyCalculator(['Sandrone', 'Furina']),
          },
        }
      )
      fireEvent.mouseOver(screen.getByText(/^Current builds /))
      expect((await screen.findByRole('tooltip')).textContent).toMatch(/Burst/)
    })

    it('stays “Below current” where it has nothing to say, or it may be outdated', () => {
      const missed = {
        unmet: { Furina: [0] },
        shortfalls: { Furina: [{ path: ER, value: 1.5, min: 1.6 }] },
      }
      show({})
      expect(pill()).toBeUndefined()
      cleanup()
      show(missed, { total: 6_500_000 })
      expect(pill()).toBeUndefined()
      cleanup()
      show(missed, { stale: 'gear' })
      expect(pill()).toBeUndefined()
      expect(screen.getByText(/^Below current/)).toBeTruthy()
    })

    it('compares with nothing once the team uses the builds found', () => {
      vi.mocked(changedMembers).mockReturnValueOnce([])
      mockTeam = {
        name: 'Abyss Team',
        savedOptimization: { tc: { savedBuildId: 'found' } },
        loadoutData: [
          { teamCharId: 'tc', buildType: 'real', buildId: 'found' },
        ],
      }
      show({
        unmet: { Furina: [0] },
        shortfalls: { Furina: [{ path: ER, value: 1.5, min: 1.6 }] },
      })
      expect(screen.getByText('Using saved builds')).toBeTruthy()
      expect(pill()).toBeUndefined()
      expect(screen.queryByText(/^Below current/)).toBeNull()
    })
  })

  it('keeps the Auto-rank switch, and ranks the shown result when it is turned on', () => {
    setAutoRankEquipment(false)
    const onStart = vi.fn()
    render(
      <ThemeProvider theme={theme}>
        <GearRankingControls
          done={0}
          total={2}
          running={false}
          standalone
          onStart={onStart}
          onStop={vi.fn()}
        />
      </ThemeProvider>
    )
    const toggle = screen.getByRole('checkbox', {
      name: /Auto-rank after optimize/i,
    }) as HTMLInputElement
    expect(toggle.checked).toBe(false)
    expect(readAutoRankEquipment()).toBe(false)

    fireEvent.click(toggle)
    expect(toggle.checked).toBe(true)
    expect(readAutoRankEquipment()).toBe(true)
    expect(onStart).toHaveBeenCalledTimes(1)

    fireEvent.click(toggle)
    expect(readAutoRankEquipment()).toBe(false)
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('leaves a ranking that already runs alone when Auto-rank is turned on', () => {
    setAutoRankEquipment(false)
    const onStart = vi.fn()
    const onStop = vi.fn()
    render(
      <ThemeProvider theme={theme}>
        <GearRankingControls
          done={1}
          total={2}
          running
          onStart={onStart}
          onStop={onStop}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('checkbox', { name: /Auto-rank/i }))
    expect(readAutoRankEquipment()).toBe(true)
    expect(onStart).not.toHaveBeenCalled()
    expect(onStop).not.toHaveBeenCalled()
    setAutoRankEquipment(false)
  })

  it('saves in one click using the persisted format and lets the user customize via the split caret', () => {
    mockSaveTeamResult.mockClear()
    render(
      <ThemeProvider theme={theme}>
        <TeamOptResults
          buffs={[]}
          teamId="team_1"
          members={baseMembers}
          result={makeResult()}
          seconds={12}
          runTeamOpt={initTeamOpt()}
          rotationTime={20}
          teamData={undefined}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>
    )

    // 1. Main button saves in one click with zero popover using the current format
    fireEvent.click(
      screen.getByRole('button', { name: 'Save and use on this team' })
    )
    expect(mockSaveTeamResult).toHaveBeenCalledTimes(1)
    expect(mockSaveTeamResult.mock.calls[0][3]).toBe(
      'Abyss Team (team optimized)'
    )
    expect(screen.queryByLabelText('Build name')).toBeNull()

    // 2. Split caret opens popover to edit build name & persist reusable `{team}` format
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Customize build name or default format',
      })
    )
    const input = screen.getByLabelText('Build name') as HTMLInputElement
    expect(input.value).toBe('Abyss Team (team optimized)')

    fireEvent.change(input, { target: { value: 'Abyss Team - SO' } })
    fireEvent.click(
      screen.getByLabelText(/Save as default format for future saves/i)
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(mockSaveTeamResult).toHaveBeenCalledTimes(2)
    expect(mockSaveTeamResult.mock.calls[1][3]).toBe('Abyss Team - SO')
    expect(readSavedBuildNameFormat()).toBe('{team} - SO')

    // 3. Subsequent one-click save automatically follows the persisted custom format
    fireEvent.click(
      screen.getByRole('button', { name: 'Save and use on this team' })
    )
    expect(mockSaveTeamResult).toHaveBeenCalledTimes(3)
    expect(mockSaveTeamResult.mock.calls[2][3]).toBe('Abyss Team - SO')

    // 4. One-off custom name edit via caret does not overwrite the persisted format
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Customize build name or default format',
      })
    )
    const input2 = screen.getByLabelText('Build name') as HTMLInputElement
    expect(input2.value).toBe('Abyss Team - SO')
    fireEvent.change(input2, { target: { value: 'One-off Boss Run' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(mockSaveTeamResult).toHaveBeenCalledTimes(4)
    expect(mockSaveTeamResult.mock.calls[3][3]).toBe('One-off Boss Run')
    expect(readSavedBuildNameFormat()).toBe('{team} - SO')
  })
})
