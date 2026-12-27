// @vitest-environment jsdom
// juanlab: three teams for Stygian Onslaught, tests of their results, of the HP ÷ DPS tag and of the on-field characters
import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { InApp, standInForBrowser } from '../../../tests/openTeam'
import { DataChanged } from '../keptResult'
import type { BestTeamRow } from '../searchRows'
import { TEXT, testDatabase } from '../testTeams'
import { MainsPicker } from './MainsPicker'
import { useSave } from './saveAll'
import { TrioFoot } from './TrioFoot'
import { TrioResults } from './TrioResults'
import type { TimedTeam, TrioRow } from './types'

// (every boss of the season has its fight modelled: the tag is tried on one taken as if not)
vi.mock('./season', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hpOverDps: (bossId: number) => bossId === 1009061,
}))

vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CharacterSingleSelectionModal: ({
    show,
    onSelect,
  }: {
    show: boolean
    onSelect: (key: string) => void
  }) =>
    show ? (
      <button type="button" onClick={() => onSelect('Ganyu')}>
        pick Ganyu
      </button>
    ) : null,
}))
vi.setConfig({ testTimeout: 30_000 })

beforeAll(standInForBrowser)
afterEach(cleanup)

const { database } = testDatabase()
const show = (ui: ReactNode) => render(<InApp database={database}>{ui}</InApp>)

/** The results and, once the search has ended, their foot, as the dialog has them */
function Trio({
  total,
  onSave,
  saved,
  ...props
}: Omit<ComponentProps<typeof TrioResults>, 'ids'> & {
  total: number | undefined
  onSave?: () => Promise<string[]>
  saved?: readonly string[]
}) {
  const { rows, running, stale, changed } = props
  const saving = useSave(rows, onSave, saved)
  return (
    <>
      <TrioResults {...props} ids={saving.ids} />
      {!running && rows.some((r) => r.row) && (
        <TrioFoot
          rows={rows}
          total={total}
          stale={stale}
          changed={changed}
          saving={onSave && saving}
        />
      )}
    </>
  )
}

/** Modelled, modelled, only HP ÷ DPS */
const SHELL = 1014061
const BLADE = 1012063
const WOLF = 1009061
const TAG = 'HP ÷ DPS'
const TEAMS: Record<number, CharacterKey[]> = {
  [SHELL]: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'],
  [BLADE]: ['Chasca', 'Bennett', 'Furina', 'Ororon'],
  [WOLF]: ['Wanderer', 'Faruzan', 'Layla', 'Mona'],
}

const teamRow = (
  members: CharacterKey[],
  over: Partial<BestTeamRow> = {}
): BestTeamRow =>
  ({
    members,
    dps: 84200,
    total: 1684000,
    seconds: 20,
    stage: 'full',
    rotation: { text: TEXT, opener: '', kind: 'library' },
    timing: '',
    sources: Object.fromEntries(
      members.map((k) => [k, { kind: 'tc', rolls: 14, asked: 28 }])
    ),
    erShort: [],
    gear: {},
    overCap: [],
    current: false,
    standard: { rolls: 28 },
    result: {
      constellations: Object.fromEntries(members.map((k, i) => [k, i])),
      builds: Object.fromEntries(
        members.map((k) => [
          k,
          {
            weapon: { key: 'FavoniusLance', refinement: 3 },
            sets: { TenacityOfTheMillelith: 4 },
            mains: { sands: 'hp_', goblet: 'hp_', circlet: 'critRate_' },
            rolls: { hp_: 14 },
          },
        ])
      ),
      energyRecharge: {
        [members[1]!]: { target: 100, minimum: 180, value: 164 },
      },
    },
    ...over,
  }) as unknown as BestTeamRow
const timed = (
  members: CharacterKey[],
  over: Partial<TimedTeam> = {}
): TimedTeam => ({
  id: [...members].sort().join('|'),
  main: members[0]!,
  characters: members.map(charKeyToLocCharKey),
  gear: [],
  seconds: [],
  full: [],
  erShort: false,
  unowned: false,
  ...over,
})
const bossOf = (id: number) => stygianBosses.find((b) => b.id === id)!
const trioRow = (
  id: number,
  seconds: number | undefined,
  over: Partial<TrioRow> = {}
): TrioRow => ({
  boss: bossOf(id),
  team: timed(TEAMS[id]!),
  row: teamRow(TEAMS[id]!),
  seconds,
  settled: true,
  copies: [],
  unowned: [],
  alternatives: [],
  ...over,
})
const without = (id: number): TrioRow => ({
  boss: bossOf(id),
  settled: false,
  copies: [],
  unowned: [],
  alternatives: [],
})
const three = () => [
  trioRow(SHELL, 92),
  trioRow(BLADE, 108),
  trioRow(WOLF, 135),
]

const rows = () =>
  screen
    .getAllByRole('listitem')
    .filter((li) => within(li).queryByRole('heading', { level: 4 }))
const rowAt = (i: number) => within(rows()[i]!)
const totalLine = () => within(screen.getByText('Total').parentElement!)
const saveButton = (name = 'Save the 3 teams') =>
  screen.getByRole('button', { name })
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true'
/** What a screen reader says of it beside its name */
const described = (el: HTMLElement) =>
  document.getElementById(el.getAttribute('aria-describedby') ?? '')
    ?.textContent

describe('a time that is only HP ÷ DPS', () => {
  it('has its tag beside it, in the row and in the total; the modelled ones have none', () => {
    show(<Trio rows={three()} total={335} running={false} />)
    expect(rows()).toHaveLength(3)
    expect(rowAt(0).queryByText(TAG)).toBeNull()
    expect(rowAt(1).queryByText(TAG)).toBeNull()
    // (in the same line as the time)
    const time = rowAt(2).getByText('2:15')
    expect(within(time.parentElement!).getByText(TAG)).toBeTruthy()
    expect(totalLine().getByText('5:35')).toBeTruthy()
    expect(totalLine().getByText(TAG)).toBeTruthy()
  })

  it('says what it means to the keyboard and to a screen reader too', async () => {
    show(<Trio rows={three()} total={335} running={false} />)
    const tag = rowAt(2).getByText(TAG).closest<HTMLElement>('[tabindex="0"]')!
    expect(tag.getAttribute('title')).toMatch(/^Mechanics not simulated: /)
  })

  it('the Tab key reaches it and shows what it means', async () => {
    show(<Trio rows={three()} total={335} running={false} />)
    const tag = rowAt(2).getByText(TAG).closest<HTMLElement>('[tabindex="0"]')!
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => tag.focus())
    expect(document.activeElement).toBe(tag)
    expect((await screen.findByRole('tooltip')).textContent).toMatch(
      /^Mechanics not simulated: /
    )
  })

  it('a total of modelled bosses has no tag', () => {
    show(
      <Trio
        rows={[trioRow(SHELL, 92), trioRow(BLADE, 108)]}
        total={200}
        running={false}
      />
    )
    expect(totalLine().getByText('3:20')).toBeTruthy()
    expect(screen.queryByText(TAG)).toBeNull()
  })

  it('marks each alternative, and the time while it runs', async () => {
    const alternative = (members: CharacterKey[], seconds: number) => ({
      team: timed(members),
      row: teamRow(members, { stage: 'estimate' }),
      seconds,
    })
    const found = [
      trioRow(SHELL, 92, {
        alternatives: [alternative(['Ganyu', 'Diona', 'Sayu', 'Lisa'], 99)],
      }),
      trioRow(BLADE, 108),
      trioRow(WOLF, 135, {
        settled: false,
        alternatives: [
          alternative(['Ganyu', 'Diona', 'Sayu', 'Lisa'], 140),
          alternative(['Klee', 'Diona', 'Sayu', 'Lisa'], 150),
        ],
      }),
    ]
    show(<Trio rows={found} total={335} running />)
    expect(rowAt(2).getAllByText(TAG)).toHaveLength(1)
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Details' }))
    const list = within(
      await rowAt(2).findByRole('list', { name: 'Alternatives' })
    )
    const items = list.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    for (const item of items) {
      expect(within(item).getByText(TAG)).toBeTruthy()
      expect(within(item).getByText('quick estimate')).toBeTruthy()
    }
    expect(within(items[0]!).getByText('2:20')).toBeTruthy()
    expect(within(items[0]!).getByText('20 s over')).toBeTruthy()
    expect(items[1]!.textContent).toContain('Klee · Diona · Sayu · Lisa')
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Details' }))
    const other = await rowAt(0).findByRole('list', { name: 'Alternatives' })
    expect(within(other).queryByText(TAG)).toBeNull()
  })
})

describe('a boss’s row', () => {
  it('names the boss and its members, and says whether it is beaten in time', () => {
    show(<Trio rows={three()} total={335} running={false} />)
    expect(
      rowAt(0).getByRole('heading', { name: /^Chimeric Shellspinner/ })
    ).toBeTruthy()
    expect(rowAt(0).getByText('Hu Tao')).toBeTruthy()
    expect(rowAt(0).getByText('1:32')).toBeTruthy()
    expect(rowAt(0).getByText('within 2:00')).toBeTruthy()
    expect(rowAt(2).getByText('15 s over')).toBeTruthy()
    expect(rowAt(2).queryByText('within 2:00')).toBeNull()
  })

  it('an estimate and a full calculation are told apart in words, in the total too', () => {
    const found = [
      trioRow(SHELL, 92),
      trioRow(BLADE, 108, { settled: false }),
      trioRow(WOLF, 135),
    ]
    show(<Trio rows={found} total={335} running={false} />)
    expect(rowAt(0).getByText('full calculation')).toBeTruthy()
    expect(rowAt(0).queryByText('quick estimate')).toBeNull()
    expect(rowAt(1).getByText('quick estimate')).toBeTruthy()
    expect(rowAt(1).queryByText('full calculation')).toBeNull()
    expect(totalLine().getByText('quick estimate')).toBeTruthy()
    cleanup()
    show(<Trio rows={three()} total={335} running={false} />)
    expect(screen.queryByText('quick estimate')).toBeNull()
  })

  it('with no team it says so, and there is no total', () => {
    show(
      <Trio
        rows={[trioRow(SHELL, 92), trioRow(BLADE, 108), without(WOLF)]}
        total={200}
        running={false}
        tried={12}
      />
    )
    expect(rowAt(2).getByText(/^Teams tried: 12\. None found/)).toBeTruthy()
    // (it was looked for by HP ÷ DPS)
    expect(rowAt(2).getByText(TAG)).toBeTruthy()
    expect(rowAt(2).queryByRole('button', { name: 'Details' })).toBeNull()
    expect(screen.queryByText('Total')).toBeNull()
    expect(screen.getByText('Teams for 2 of 3 bosses')).toBeTruthy()
  })

  it.each([
    [{ interrupted: true, tried: 99 }],
    [{ budgetCut: true, tried: 1 }],
    [{ tried: 12 }],
  ])('with teams tried and none for a boss (%o), it says so', (cut) => {
    const tried = `Teams tried: ${cut.tried}. None found that beats it within 10 minutes`
    // (one that beats it may be there, but share a character or a piece with the other two)
    show(
      <Trio
        rows={[trioRow(SHELL, 92), trioRow(BLADE, 108), without(WOLF)]}
        total={undefined}
        running={false}
        {...cut}
      />
    )
    const line = rowAt(2).getByText(
      `${tried} with the characters and gear left`
    )
    expect(within(line.parentElement!).getByText(TAG)).toBeTruthy()
    cleanup()
    show(
      <Trio
        rows={[SHELL, BLADE, WOLF].map(without)}
        total={undefined}
        running={false}
        {...cut}
      />
    )
    expect(screen.getAllByText(tried)).toHaveLength(3)
    expect(screen.queryByText(/before the search ended/)).toBeNull()
  })

  it('the total is the sum of the times shown', () => {
    show(
      <Trio
        rows={[SHELL, BLADE, WOLF].map((id) => trioRow(id, 120.1))}
        total={360.3}
        running={false}
      />
    )
    expect(screen.getAllByText('2:01')).toHaveLength(3)
    expect(totalLine().getByText('6:03')).toBeTruthy()
  })

  it('while it runs, one with no team yet is still searched for', () => {
    show(
      <Trio
        rows={[trioRow(SHELL, 92), trioRow(BLADE, 108), without(WOLF)]}
        total={undefined}
        running
      />
    )
    const searching = rowAt(2).getByText('Still searching')
    expect(within(searching.parentElement!).getByText(TAG)).toBeTruthy()
    expect(screen.queryByText(/None found/)).toBeNull()
  })

  it('an unknown time is a dash with no verdict, and there is no total', () => {
    show(
      <Trio
        rows={[trioRow(SHELL, 92), trioRow(BLADE, undefined)]}
        total={undefined}
        running={false}
      />
    )
    expect(rowAt(1).getByText('—')).toBeTruthy()
    expect(rowAt(1).queryByText(/within|over/)).toBeNull()
    expect(screen.queryByText('Total')).toBeNull()
  })

  it('warns of a weapon not owned, naming who and which; Save stays available', () => {
    const found = three()
    found[1] = trioRow(BLADE, 108, { unowned: ['Bennett', 'Furina'] })
    show(
      <Trio rows={found} total={335} running={false} onSave={async () => []} />
    )
    expect(
      rowAt(1).getByText('Bennett: weapon not owned (Favonius Lance)')
    ).toBeTruthy()
    expect(
      rowAt(1).getByText('Furina: weapon not owned (Favonius Lance)')
    ).toBeTruthy()
    expect(rowAt(0).queryByText(/not owned/)).toBeNull()
    expect(rowAt(2).queryByText(/not owned/)).toBeNull()
    expect(off(saveButton())).toBe(false)
  })

  it('labels an adapted rotation and who is short of Energy Recharge, as for one team', () => {
    const found = three()
    found[0] = trioRow(SHELL, 92, {
      row: teamRow(TEAMS[SHELL]!, {
        erShort: ['Yelan', 'Xingqiu'],
        uncharged: ['Yelan'],
        rotation: {
          text: TEXT,
          opener: '',
          kind: 'adapted',
          adaptedFrom: ['HuTao', 'Yelan'],
        } as BestTeamRow['rotation'],
      }),
    })
    show(<Trio rows={found} total={335} running={false} />)
    expect(rowAt(0).getByText('adapted rotation')).toBeTruthy()
    expect(
      rowAt(0).getByText('Yelan is below the Energy Recharge needed')
    ).toBeTruthy()
    // (only a little short)
    expect(rowAt(0).getByText('Xingqiu: some Bursts late')).toBeTruthy()
    expect(rowAt(1).getByText('ready rotation')).toBeTruthy()
  })

  it('shows the first rotation of KQM’s guides it begins with', () => {
    const found = three()
    found[0] = trioRow(SHELL, 92, {
      row: teamRow(TEAMS[SHELL]!, {
        rotation: {
          text: TEXT,
          opener: `Yelan E -> ${TEXT}`,
          kind: 'library',
          first: { start: { text: 'Yelan E', guide: 'yelan' } },
        } as BestTeamRow['rotation'],
      }),
    })
    show(<Trio rows={found} total={335} running={false} />)
    expect(rowAt(0).getByText('First rotation: Yelan E')).toBeTruthy()
    expect(rowAt(1).queryByText(/First rotation/)).toBeNull()
  })

  it('says who skips the Bursts they have no Energy for', () => {
    const found = three()
    found[0] = trioRow(SHELL, 92, {
      row: teamRow(TEAMS[SHELL]!, {
        skipped: { every: { Yelan: 2 }, late: ['Zhongli'] },
      }),
    })
    show(<Trio rows={found} total={335} running={false} />)
    expect(rowAt(0).getByText('Yelan: Burst every 2 rotations')).toBeTruthy()
    expect(
      rowAt(0).getByText('Zhongli: first Burst from the third rotation')
    ).toBeTruthy()
    expect(rowAt(1).queryByText(/Burst every/)).toBeNull()
  })

  it('details: each member’s gear', async () => {
    show(<Trio rows={three()} total={335} running={false} />)
    const details = rowAt(0).getByRole('button', { name: 'Details' })
    expect(details.getAttribute('aria-expanded')).toBe('false')
    // (three alike: each with its boss)
    expect(described(details)).toMatch(/^Chimeric Shellspinner/)
    fireEvent.click(details)
    const zhongli = await rowAt(0).findByRole('group', { name: 'Zhongli' })
    expect(zhongli.textContent).toContain('Favonius Lance R3')
  })
})

describe('what is said of the search', () => {
  it('always that it is an estimate', () => {
    const line = 'An estimate, not a guarantee'
    show(<Trio rows={three()} total={335} running={false} />)
    expect(screen.getByText(line)).toBeTruthy()
    cleanup()
    show(<Trio rows={[]} total={undefined} running />)
    expect(screen.getByText(line)).toBeTruthy()
  })

  it('the difficulty they were made for', () => {
    show(<Trio rows={three()} total={335} running={false} difficulty="dire" />)
    expect(screen.getByText('Dire · Lv. 110')).toBeTruthy()
  })

  it('stopped, out of time, and the mains no team could be made for', () => {
    show(
      <Trio
        rows={three()}
        total={335}
        running={false}
        interrupted
        budgetCut
        tried={52}
        without={['HuTao', 'TravelerGeo']}
      />
    )
    expect(screen.getByText(/^Stopped: /)).toBeTruthy()
    expect(screen.getByText('Teams tried in the time planned: 52')).toBeTruthy()
    expect(
      screen.getByText('No team possible for: Hu Tao, Lumine · Geo')
    ).toBeTruthy()
  })

  it('the notes come in a status there from the start, and are not put again', () => {
    const at = (running: boolean) => (
      <InApp database={database}>
        <Trio
          rows={three()}
          total={335}
          running={running}
          interrupted={!running}
          budgetCut={!running}
          without={running ? [] : ['HuTao']}
        />
      </InApp>
    )
    const view = render(at(true))
    const regions = screen.getAllByRole('status')
    view.rerender(at(false))
    const notes = [
      /^Stopped: /,
      /^Teams tried in the time planned: /,
      'No team possible for: Hu Tao',
    ].map((text) => screen.getByText(text))
    const region = notes[0]!.closest<HTMLElement>('[role="status"]')!
    expect(regions).toContain(region)
    expect(notes.every((note) => region.contains(note))).toBe(true)
    // (what is always there is not said again)
    expect(within(region).queryByText(/not a guarantee/)).toBeNull()
    const changes = new MutationObserver(() => {})
    for (const status of regions)
      changes.observe(status, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    view.rerender(at(false))
    expect(changes.takeRecords()).toHaveLength(0)
    changes.disconnect()
  })

  it('no boss covered at all, out of time: no verdict either', () => {
    show(<Trio rows={[]} total={undefined} running={false} budgetCut />)
    expect(
      screen.getByText('No team found before the search ended')
    ).toBeTruthy()
    expect(screen.queryByText(/^No valid team/)).toBeNull()
  })

  it('no boss covered at all: one line, and nothing to save', () => {
    show(
      <Trio
        rows={[]}
        total={undefined}
        running={false}
        onSave={async () => []}
      />
    )
    expect(screen.getByText('No valid team with these characters')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Save the 3 teams', () => {
  it('is off with its reason while a team shown is not settled, and once the builds changed', () => {
    const onSave = vi.fn(async () => [])
    const found = [
      trioRow(SHELL, 92),
      trioRow(BLADE, 108),
      trioRow(WOLF, 135, { settled: false }),
    ]
    show(<Trio rows={found} total={335} running={false} onSave={onSave} />)
    expect(off(saveButton())).toBe(true)
    expect(described(saveButton())).toBe('Only full calculations can be saved')
    fireEvent.click(saveButton())
    cleanup()
    show(
      <Trio
        rows={three()}
        total={335}
        running={false}
        changed
        onSave={onSave}
      />
    )
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    fireEvent.click(saveButton())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('out of date is said beside it too, once', () => {
    const at = (over: Partial<ComponentProps<typeof Trio>>) =>
      show(
        <Trio
          rows={three()}
          total={335}
          running={false}
          stale
          onSave={async () => []}
          {...over}
        />
      )
    const beside = () =>
      within(saveButton().parentElement!.parentElement!).queryByText(
        'Recalculate'
      )
    at({})
    expect(beside()).toBeTruthy()
    expect(off(saveButton())).toBe(false)
    cleanup()
    // (its reason to be off says it)
    at({ changed: true })
    expect(beside()).toBeNull()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
  })

  it('is not there without a way to save', () => {
    show(<Trio rows={three()} total={335} running={false} />)
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
  })

  it('saves once, then each row opens its own team', async () => {
    const onSave = vi.fn(async () => ['a', 'c'])
    const onOpenTeam = vi.fn()
    // (a boss without a team has none saved)
    const found = [trioRow(SHELL, 92), without(BLADE), trioRow(WOLF, 135)]
    show(
      <Trio
        rows={found}
        total={undefined}
        running={false}
        onSave={onSave}
        onOpenTeam={onOpenTeam}
      />
    )
    expect(screen.queryByRole('button', { name: 'Open the team' })).toBeNull()
    const save = saveButton('Save the 2 teams')
    fireEvent.click(save)
    fireEvent.click(save)
    await waitFor(() => expect(save.textContent).toBe('Saved'))
    fireEvent.click(save)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(
      screen
        .getAllByRole('status')
        .some((s) => s.textContent === 'Saved as new teams')
    ).toBe(true)
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith('c')
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith('a')
    expect(rowAt(1).queryByRole('button')).toBeNull()
  })

  it('saved before: it opens them, and cannot save them again', () => {
    show(
      <Trio
        rows={three()}
        total={335}
        running={false}
        onSave={async () => []}
        saved={['a', 'b', 'c']}
        onOpenTeam={() => {}}
      />
    )
    expect(off(saveButton('Saved'))).toBe(true)
    expect(
      screen.getAllByRole('button', { name: 'Open the team' })
    ).toHaveLength(3)
  })

  it.each([
    ['fewer', ['a', 'b']],
    ['more', ['a', 'b', 'c', 'd']],
    ['none', []],
  ])('ids that are not one per team (%s) are not these teams’', (_, saved) => {
    show(
      <Trio
        rows={three()}
        total={335}
        running={false}
        onSave={async () => []}
        saved={saved}
        onOpenTeam={() => {}}
      />
    )
    expect(off(saveButton())).toBe(false)
    expect(screen.queryByRole('button', { name: 'Open the team' })).toBeNull()
  })

  it('a new search’s teams are not the ones saved', async () => {
    const onSave = vi.fn(async () => ['a', 'b', 'c'])
    const view = show(
      <Trio rows={three()} total={335} running={false} onSave={onSave} />
    )
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    view.rerender(
      <InApp database={database}>
        <Trio rows={three()} total={335} running={false} onSave={onSave} />
      </InApp>
    )
    expect(off(saveButton())).toBe(false)
  })

  it('a save that fails says so and can be tried again', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onSave = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error('full'))
      .mockRejectedValueOnce(new DataChanged())
      .mockResolvedValue(['a', 'b', 'c'])
    show(<Trio rows={three()} total={335} running={false} onSave={onSave} />)
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Teams not saved. Try again.'
    )
    expect(errors).toHaveBeenCalledTimes(1)
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    await screen.findByRole('alert')
    // (data changed is no fault of the site's)
    expect(errors).toHaveBeenCalledTimes(1)
    fireEvent.click(saveButton())
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    errors.mockRestore()
  })
})

describe('MainsPicker', () => {
  const character = (characterKey: CharacterKey, built: boolean) => ({
    characterKey,
    name: characterKey,
    built,
    constellation: 0,
  })
  const characters = [
    character('HuTao', true),
    character('Chasca', false),
    character('Wanderer', true),
    character('Ganyu', false),
  ]
  function Picker({
    start,
    disabled = false,
  }: {
    start: CharacterKey[]
    disabled?: boolean
  }) {
    const [mains, setMains] = useState(start)
    return (
      <MainsPicker
        mains={mains}
        characters={characters}
        disabled={disabled}
        onChange={setMains}
      />
    )
  }
  const button = (name: string) =>
    screen.getByRole('button', { name }) as HTMLButtonElement

  it('takes one out, asks for three, adds one', () => {
    show(<Picker start={['HuTao', 'Chasca', 'Wanderer']} />)
    const group = within(
      screen.getByRole('group', { name: 'On field (3 to 6)' })
    )
    expect(group.getAllByText('build')).toHaveLength(2)
    expect(group.getAllByText('TC')).toHaveLength(1)
    expect(screen.queryByText('Choose at least 3 characters')).toBeNull()
    act(() => button('Remove Chasca').focus())
    fireEvent.click(button('Remove Chasca'))
    expect(group.queryByText('Chasca')).toBeNull()
    expect(screen.getByText('Choose at least 3 characters')).toBeTruthy()
    // (the keyboard stays where it was)
    expect(document.activeElement).toBe(button('Remove Hu Tao'))
    fireEvent.click(button('Remove Hu Tao'))
    expect(document.activeElement).toBe(button('Add an on-field character'))
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Ganyu'))
    expect(group.getByText('Ganyu')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'pick Ganyu' })).toBeNull()
  })

  it('no seventh, and nothing changes while disabled', () => {
    show(
      <Picker
        start={[
          'HuTao',
          'Chasca',
          'Wanderer',
          'Neuvillette',
          'Klee',
          'TravelerGeo',
        ]}
      />
    )
    expect(screen.getByText('At most 6 characters')).toBeTruthy()
    fireEvent.click(button('Add an on-field character'))
    expect(screen.queryByRole('button', { name: 'pick Ganyu' })).toBeNull()
    cleanup()
    show(<Picker start={['HuTao', 'Chasca', 'Wanderer']} disabled />)
    expect(button('Remove Hu Tao').disabled).toBe(true)
    expect(button('Add an on-field character').disabled).toBe(true)
  })
})
