// @vitest-environment jsdom

import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createRef, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TeamInvestment } from './TeamInvestment'

const calls = vi.hoisted(() => vi.fn())
const started = vi.hoisted(() => vi.fn())
/** Who an upgrade leaves short of a requirement */
const shortWith = vi.hoisted(() =>
  vi.fn(
    (_signatures: Partial<Record<CharacterKey, number>>): CharacterKey[] => []
  )
)
const rotationFields = new Map<string, string>()

const mockDatabase = {
  chars: {
    get: (ck: CharacterKey) => ({
      constellation: ck === 'Bennett' ? 6 : 0,
    }),
  },
  weapons: {
    get: (id: string) =>
      id === 'w_fav'
        ? { id, key: 'FavoniusSword' as WeaponKey, refinement: 5 }
        : { id, key: 'SkywardBlade' as WeaponKey, refinement: 1 },
  },
  buildTcs: { get: () => undefined },
  teams: {
    get: () => ({
      name: 'Test Team',
      rotationDocuments: { inventory: { Text: 'Furina E Q -> Bennett E Q' } },
    }),
    getRotationField: (id: string, field: string) =>
      rotationFields.get(`${id}:${field}`) ?? null,
    setRotationField: (id: string, field: string, value: string | null) => {
      if (value === null) rotationFields.delete(`${id}:${field}`)
      else rotationFields.set(`${id}:${field}`, value)
    },
  },
}

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => mockDatabase,
  useDBMeta: () => ({ gender: 'F' }),
  useTeam: (_: string, pick?: (team: unknown) => unknown) =>
    pick ? pick(mockDatabase.teams.get()) : mockDatabase.teams.get(),
}))

vi.mock('./MemberAvatar', () => ({
  MemberAvatar: ({ characterKey }: { characterKey: string }) => (
    <span data-avatar={characterKey} />
  ),
}))

vi.mock('./rotationReplay', () => ({
  useMemberNames: (members: TeamOptMember[]) =>
    members.map((m) => ({
      characterKey: m.characterKey,
      name: m.characterKey,
    })),
  teamRunRotation: () => undefined,
  kqmRunRotation: () => ({
    text: '',
    opener: '',
    timing: { edits: {} },
    frameData: {},
    names: [],
  }),
}))
vi.mock('./RotationWriter', () => ({
  editorSx: {},
}))

vi.mock('./RotationInline', () => ({
  RotationReadout: ({ text }: { text: string }) => <span>{text}</span>,
}))

vi.mock('./consInvestment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./consInvestment')>()
  return {
    ...actual,
    startInvestment: (...args: unknown[]) => (
      started(args),
      {
        key: 'snapshot',
        close: vi.fn(),
        evaluate: vi.fn(
          async ({
            cons,
            signatures,
            text,
            autoCandidates,
            summaryOnly,
          }: {
            cons: Partial<Record<CharacterKey, number>>
            signatures?: Partial<Record<CharacterKey, number>>
            text?: string
            autoCandidates?: string[]
            summaryOnly?: boolean
          }) => {
            calls({ cons, signatures, summaryOnly })
            const furinaC = cons.Furina ?? 0
            const yelanC = cons.Yelan ?? 0
            const flinsC = cons.Flins ?? 0
            const furinaSig = signatures?.Furina ? 1 : 0
            const yelanSig = signatures?.Yelan ? 1 : 0
            const autoRotation =
              !text && autoCandidates?.length ? autoCandidates[0] : undefined
            const rotBonus = text || autoRotation ? 1.05 : 1
            const mult =
              (1 + furinaC * 0.14 + (furinaC >= 2 ? 0.1 : 0)) *
              (1 + yelanC * 0.08) *
              (1 + flinsC * 0.1) *
              (1 + furinaSig * 0.12) *
              (1 + yelanSig * 0.16) *
              rotBonus
            const total = Math.round(2_000_000 * mult)
            const unmetMembers = shortWith(signatures ?? {})
            return {
              team: total,
              members: summaryOnly
                ? {}
                : {
                    Furina: Math.round(total * 0.5),
                    Yelan: Math.round(total * 0.4),
                    Bennett: Math.round(total * 0.1),
                  },
              seconds: 20,
              builds: {},
              ...(autoRotation ? { autoRotation } : {}),
              ...(unmetMembers.length ? { unmet: true, unmetMembers } : {}),
            }
          }
        ),
      }
    ),
  }
})

vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CardImageDialog: ({
    render,
    watermark,
    header,
    placeholder,
    onClose,
    children,
  }: {
    render?: () => unknown
    watermark?: () => unknown
    header: ReactNode
    placeholder: ReactNode
    onClose: () => void
    children: ReactNode
  }) => (
    <div role="dialog">
      {header}
      {render ? (
        <div data-testid="chart">{JSON.stringify(watermark?.())}</div>
      ) : (
        placeholder
      )}
      {children}
      <button type="button" onClick={onClose}>
        Close chart
      </button>
    </div>
  ),
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
  WeaponName: ({ weaponKey }: { weaponKey: WeaponKey }) => <>{weaponKey}</>,
}))
vi.mock('@genshin-optimizer/engine/sim', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  parseRotation: () => ({ warnings: [] }),
}))

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    i18n: {},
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

const theme = createTheme({ palette: { mode: 'dark' } })

const makeMember = (characterKey: CharacterKey): TeamOptMember =>
  ({
    characterKey,
    weaponId: 'w_fav',
    isTc: false,
    artifactIds: {},
    teamCharId: `tc_${characterKey}`,
    teamChar: { optConfigId: `opt_${characterKey}` },
    loadoutDatum: {},
  }) as unknown as TeamOptMember

const makeResult = (): TeamOptResult => ({
  builds: {},
  weapons: { Furina: 'w_fav', Yelan: 'w_fav', Bennett: 'w_fav' },
  before: {
    total: 1_800_000,
    members: { Furina: 900_000, Yelan: 700_000, Bennett: 200_000 },
    attacks: {},
    unmet: {},
  },
  after: {
    total: 2_000_000,
    members: { Furina: 1_000_000, Yelan: 800_000, Bennett: 200_000 },
    attacks: {},
    unmet: {},
  },
  rounds: 2,
  optimized: ['Furina', 'Yelan', 'Bennett'],
})

beforeEach(() => {
  rotationFields.clear()
  calls.mockClear()
  started.mockClear()
  shortWith.mockReset().mockReturnValue([])
})

afterEach(() => {
  cleanup()
})

describe('TeamInvestment panel', () => {
  it('with weapon refinements off, each member keeps its weapon and refinement limit, both dimmed, and its constellation limit editable', () => {
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_weapons_off"
          members={[makeMember('Furina'), makeMember('Yelan')]}
          mode="inventory"
          setup={initTeamOpt()}
          result={makeResult()}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Options' }))
    const disabled = (name: string) =>
      screen
        .getAllByRole('combobox', { name })
        .map((c) => c.getAttribute('aria-disabled') === 'true')
    expect(disabled('Weapon to pull')).toEqual([false, false])
    expect(disabled('Highest refinement')).toEqual([false, false])
    fireEvent.click(screen.getByLabelText(/5★ weapon refinements/))
    expect(disabled('Weapon to pull')).toEqual([true, true])
    expect(disabled('Highest refinement')).toEqual([true, true])
    expect(disabled('Highest constellation')).toEqual([false, false])
  })

  it('pulls each member only up to the constellation chosen, and another 5★ in place of a signature', async () => {
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_caps"
          members={[makeMember('Furina'), makeMember('Yelan')]}
          mode="inventory"
          setup={initTeamOpt()}
          result={makeResult()}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Options' }))
    const pick = (name: string, index: number, option: string) => {
      fireEvent.mouseDown(screen.getAllByRole('combobox', { name })[index])
      fireEvent.click(screen.getByRole('option', { name: option }))
    }
    pick('Highest constellation', 0, 'Up to C1')
    pick('Weapon to pull', 1, 'ThunderingPulse')
    pick('Highest refinement', 1, 'Up to R2')
    // (the Options dialog: the first of the layers open)
    fireEvent.keyDown(screen.getAllByRole('presentation')[0], {
      key: 'Escape',
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Options (2)' })).toBeTruthy()
    )
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare investments' }))
    await waitFor(() => expect(calls).toHaveBeenCalled())
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Stop/ })).toBeNull()
    )
    const evaluated = calls.mock.calls.map(([c]) => c)
    expect(Math.max(...evaluated.map((c) => c.cons.Furina ?? 0))).toBe(1)
    expect(Math.max(...evaluated.map((c) => c.cons.Yelan ?? 0))).toBe(6)
    expect(Math.max(...evaluated.map((c) => c.signatures?.Yelan ?? 0))).toBe(2)
    expect(started.mock.lastCall?.[0][7]).toEqual({ Yelan: 'ThunderingPulse' })
  })

  it('ranks by damage what leaves short only who the starting team does, and says so', async () => {
    // Only Furina's signature mends Bennett's requirement; Yelan's adds more damage.
    shortWith.mockImplementation((sig) => (sig.Furina ? [] : ['Bennett']))
    const result = makeResult()
    result.after.unmet = { Bennett: [0] }
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_short"
          members={[
            makeMember('Furina'),
            makeMember('Yelan'),
            makeMember('Bennett'),
          ]}
          mode="inventory"
          setup={initTeamOpt()}
          result={result}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    expect(
      screen.getByText(
        /^The starting team already misses a requirement: .*Bennett$/
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare investments' }))
    const title = await screen.findByText('Top options for +1 pull')
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Stop/ })).toBeNull()
    )
    const ranked = title.parentElement!.parentElement!.textContent!
    expect(ranked).toMatch(/1Yelan.*\+16.*2Furina.*\+14.*3Furina.*\+12/)
    expect(ranked).toMatch(/ER unmet: .*Bennett/)
    expect(ranked).not.toContain('No evaluated allocation')
  })

  it('shows the unified overview (ladder, ranked paths, and per-member impact) with one-click budget switching', async () => {
    const members = [
      makeMember('Furina'),
      makeMember('Yelan'),
      makeMember('Bennett'),
    ]
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_1"
          members={members}
          mode="inventory"
          setup={initTeamOpt()}
          result={makeResult()}
          rotationTime={20}
        />
      </ThemeProvider>
    )

    expect(screen.getByText('Investment comparison')).toBeTruthy()
    // Select +2 pulls and run once
    fireEvent.click(screen.getByRole('button', { name: '+2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare investments' }))

    // Unified view shows ladder, top options for +2 pulls, and per-member cards all at once
    await waitFor(() => {
      expect(screen.getByText('Top options for +2 pulls')).toBeTruthy()
    })
    expect(screen.getByText('Best evaluated path by pull count')).toBeTruthy()
    const verify = screen.getByRole('button', { name: /Check all budgets/ })
    const before = calls.mock.calls.length
    fireEvent.click(verify)
    expect(await screen.findByText('Best path by pull count')).toBeTruthy()
    expect(screen.getByText('Evaluated 10 of 10 allocations')).toBeTruthy()
    expect(calls.mock.calls.length).toBeGreaterThan(before)
    expect(calls.mock.calls.length).toBe(14)
    expect(screen.getByText('Per-member upgrade value')).toBeTruthy()
    expect(screen.getAllByText(/\+38(\.0)?%/).length).toBeGreaterThan(0)

    // One-click switch to +1 pull via header pill (instant, no Re-run needed)
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    expect(screen.getByText('Top options for +1 pull')).toBeTruthy()
    expect(screen.getAllByText('R1').length).toBeGreaterThan(0)
    expect(screen.getByText('Best +1')).toBeTruthy()

    // Batched Options editing: toggling switches inside the dialog applies once on Done
    fireEvent.click(screen.getByRole('button', { name: 'Options' }))
    fireEvent.click(screen.getByLabelText(/5★ weapon refinements/))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => {
      expect(screen.queryAllByText('R1').length).toBe(0)
    })
  })

  it('starts from the character’s constellation for a theorycraft build without levels', () => {
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_tc"
          members={[
            makeMember('Furina'),
            { ...makeMember('Bennett'), isTc: true },
          ]}
          mode="inventory"
          setup={initTeamOpt()}
          result={makeResult()}
          rotationTime={20}
        />
      </ThemeProvider>
    )
    expect(screen.getByText(/C0 \S*Furina · C6 \S*Bennett/)).toBeTruthy()
  })

  describe('as a picture', () => {
    const kqmResult = (
      constellations: Partial<Record<CharacterKey, number>>
    ): KqmResult => ({
      builds: Object.fromEntries(
        Object.keys(constellations).map((ck) => [
          ck,
          {
            weapon: { key: 'SplendorOfTranquilWaters', refinement: 5 },
            sets: {},
            mains: { sands: 'hp_', goblet: 'hp_', circlet: 'critRate_' },
            rolls: {},
          },
        ])
      ),
      constellations,
      energyRecharge: {},
      after: makeResult().after,
      rankings: {},
      assumed: {},
      optimized: Object.keys(constellations) as CharacterKey[],
      rounds: 1,
    })
    const show = (
      teamId: string,
      constellations: Partial<Record<CharacterKey, number>>
    ) => {
      const ref = createRef<() => void>()
      render(
        <ThemeProvider theme={theme}>
          <TeamInvestment
            teamId={teamId}
            members={(Object.keys(constellations) as CharacterKey[]).map(
              makeMember
            )}
            mode="kqm"
            setup={initTeamOpt()}
            result={kqmResult(constellations)}
            rotationTime={20}
            shareRef={ref}
          />
        </ThemeProvider>
      )
      return { openFromMenu: () => act(() => ref.current?.()) }
    }
    const inPicture = () => within(screen.getByRole('dialog'))
    const chart = async () =>
      JSON.parse((await screen.findByTestId('chart')).textContent!)
    const close = () => fireEvent.click(screen.getByText('Close chart'))
    const costs = (record: { investment: { cost: number }[] }) =>
      record.investment.map((row) => row.cost)

    it('is the same comparison from both Share buttons, and compares a member’s C0–C6 only when asked', async () => {
      const { openFromMenu } = show('team_export', { Furina: 4 })
      fireEvent.click(
        screen.getByRole('button', { name: 'Compare investments' })
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
      const team = await chart()
      expect(team.investmentBaseCost).toBe(5)
      expect(team.investment.map((row: { sig: number[] }) => row.sig)).toEqual([
        [5],
        [5],
        [5],
      ])
      expect(calls).toHaveBeenCalledTimes(2)
      close()
      openFromMenu()
      expect((await chart()).investment).toEqual(team.investment)
      expect(calls).toHaveBeenCalledTimes(2)

      fireEvent.click(screen.getByRole('tab', { name: /Furina/ }))
      fireEvent.click(screen.getByText('Generate chart'))
      const member = await chart()
      expect(Object.keys(member.constellations.Furina)).toEqual([
        '0',
        '1',
        '2',
        '3',
        '5',
        '6',
      ])
      expect(member.constellations.Furina[0].point.members.Furina).toBe(1000000)
      expect(calls).toHaveBeenCalledTimes(8)
      close()
      openFromMenu()
      fireEvent.click(screen.getByRole('tab', { name: /Furina/ }))
      fireEvent.click(screen.getByText('Generate chart'))
      expect((await chart()).constellations).toEqual(member.constellations)
      expect(calls).toHaveBeenCalledTimes(8)
    })

    it('starts the comparison with the page’s own settings, and the page then shows it', async () => {
      const { openFromMenu } = show('team_from_menu', { Furina: 0, Yelan: 0 })
      openFromMenu()
      expect(screen.queryByTestId('chart')).toBeNull()
      fireEvent.click(inPicture().getByRole('button', { name: '+2' }))
      fireEvent.click(
        inPicture().getByRole('button', { name: 'Compare investments' })
      )
      expect(costs(await chart())).toEqual([0, 1, 2])
      const evaluated = calls.mock.calls.length
      close()
      expect(screen.getByText('Top options for +2 pulls')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
      expect(costs(await chart())).toEqual([0, 1, 2])
      expect(calls).toHaveBeenCalledTimes(evaluated)
    })

    it('goes up to the pulls picked over it: fewer at once, more by comparing on', async () => {
      const { openFromMenu } = show('team_pulls', { Furina: 0, Yelan: 0 })
      openFromMenu()
      fireEvent.click(
        inPicture().getByRole('button', { name: 'Compare investments' })
      )
      expect(costs(await chart())).toEqual([0, 1, 2, 3])
      const evaluated = calls.mock.calls.length
      fireEvent.click(inPicture().getByRole('button', { name: '+1' }))
      expect(costs(await chart())).toEqual([0, 1])
      expect(calls).toHaveBeenCalledTimes(evaluated)
      fireEvent.click(inPicture().getByRole('button', { name: '+4' }))
      await waitFor(async () =>
        expect(costs(await chart())).toEqual([0, 1, 2, 3, 4])
      )
      expect(calls.mock.calls.length).toBeGreaterThan(evaluated)
    })

    it('closed while it compares: the pulls go on for the page, a member’s C0–C6 stop', async () => {
      const { openFromMenu } = show('team_closed', { Furina: 0, Yelan: 0 })
      openFromMenu()
      fireEvent.click(
        inPicture().getByRole('button', { name: 'Compare investments' })
      )
      close()
      expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
      expect(await screen.findByText('Top options for +3 pulls')).toBeTruthy()
      await screen.findByRole('button', { name: 'Share' })

      openFromMenu()
      fireEvent.click(screen.getByRole('tab', { name: /Furina/ }))
      fireEvent.click(screen.getByText('Generate chart'))
      close()
      expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy()
    })

    it('closes for the rotations’ editor, at the member shown', async () => {
      const { openFromMenu } = show('team_edit', { Flins: 0, Furina: 0 })
      openFromMenu()
      fireEvent.click(screen.getByRole('tab', { name: /Furina/ }))
      fireEvent.click(
        inPicture().getByRole('button', { name: /Cons rotations/ })
      )
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(
        screen.getByText('Conditional rotations for unlocked constellations')
      ).toBeTruthy()
    })
  })

  it('opens Options popover and inline Cons rotations editor with constellation hints and direct row focus', async () => {
    const members = [makeMember('Flins'), makeMember('Furina')]
    render(
      <ThemeProvider theme={theme}>
        <TeamInvestment
          teamId="team_invest_2"
          members={members}
          mode="inventory"
          setup={initTeamOpt()}
          result={makeResult()}
          rotationTime={20}
        />
      </ThemeProvider>
    )

    // Idle callout highlights Flins C1 rotation hint with a 1-click button
    expect(screen.getByText(/Flins C1 alters rotation/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set C1 rotation' }))
    expect(
      screen.getByText('Conditional rotations for unlocked constellations')
    ).toBeTruthy()
    // Clicking Set C1 rotation jumps straight into Flins C1 edit mode with kit hint & Auto-find
    expect(screen.getByLabelText('Rotation at C1')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Auto-find C1 rotation' })
    ).toBeTruthy()

    // Toggle editor closed via header button
    fireEvent.click(screen.getByRole('button', { name: 'Cons rotations' }))

    // Run +1 comparison and check clickable `Needs rot` pill on Flins C1 row
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare investments' }))
    await waitFor(() => {
      expect(screen.getByText('Top options for +1 pull')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Needs rot' }))
    expect(screen.getByLabelText('Rotation at C1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save & update' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Options' }))
    expect(screen.getByText('Members to pull for')).toBeTruthy()
    expect(screen.getByLabelText(/Auto-adapt cons rotations/)).toBeTruthy()
  })
})
