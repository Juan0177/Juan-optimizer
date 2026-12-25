// @vitest-environment jsdom
// juanlab: find the best teams, tests of the dialog before a search (the search itself is mocked)

import { allKqmStandardKeys } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { kqmStandardDetail, kqmStandardName } from '../KqmStandard'
import {
  button,
  choose,
  Dialog,
  database,
  findBestTeams,
  heldSearch,
  loadRotationLibrary,
  MAIN_ROLLS,
  onClose,
  open,
  outcome,
  rollSelect,
  rows,
  search,
  searchMainRolls,
  teamId,
  useTexts,
} from './dialogTestKit'
import { markAdded } from './ownedCharacters'
import { readPrefs, writePrefs } from './prefs'
import type { FindBestTeamsArgs } from './search'
import { stored } from './testTeams'

describe('before the search', () => {
  it('preselects the main of the written rotation and shows its useful rolls', async () => {
    render(<Dialog />)
    expect(
      await screen.findByText('28 useful rolls (equipped build)')
    ).toBeTruthy()
    expect(button(/^On field/).textContent).toContain('Hu Tao')
    // (played once, though StrictMode mounts twice)
    expect(searchMainRolls).toHaveBeenCalledTimes(1)
    expect(searchMainRolls.mock.calls[0]![0]).toMatchObject({
      openTeamId: teamId,
      kqmTab: true,
      main: 'HuTao',
    })
  })

  it('loads the rotation library only once open', async () => {
    const view = render(<Dialog open={false} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loadRotationLibrary).not.toHaveBeenCalled()
    view.rerender(<Dialog />)
    await waitFor(() => expect(loadRotationLibrary).toHaveBeenCalled())
  })

  it('says when the build is the one chosen in the open team', async () => {
    const char = database.chars.get('HuTao')!
    const buildId = database.builds.new({
      characterKey: 'HuTao',
      weaponId: char.equippedWeapon,
      artifactIds: char.equippedArtifacts,
    })
    database.teams.set(teamId, (team) => {
      Object.assign(team.loadoutData[0]!, { buildType: 'real', buildId })
    })
    expect(database.teams.get(teamId)!.loadoutData[0]!.buildType).toBe('real')
    await open()
    expect(screen.getByText("28 useful rolls (open team's build)")).toBeTruthy()
  })

  it('data that cannot be read says so and can be read again', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const clone = vi.spyOn(database, 'clone').mockImplementation(() => {
      throw new Error('broken')
    })
    render(<Dialog />)
    expect(
      await screen.findByText('The team and the characters could not be read.')
    ).toBeTruthy()
    expect(button('Search').disabled).toBe(true)
    clone.mockRestore()
    errors.mockRestore()
    fireEvent.click(button('Try again'))
    expect(
      await screen.findByText('28 useful rolls (equipped build)')
    ).toBeTruthy()
    expect(screen.queryByText(/could not be read/)).toBeNull()
  })

  it('says when KQM’s limit changes the main’s rolls', async () => {
    searchMainRolls.mockResolvedValue({
      ...MAIN_ROLLS,
      rolls: 10,
      raw: 6.2,
      clamped: true,
    })
    await open()
    expect(
      screen.getByText("10 useful rolls (KQM's limit, it has 6)")
    ).toBeTruthy()
  })

  it('the roll selector lists Same as the main, KQM TC’s standards by their own names, and Custom', async () => {
    await open()
    const { t } = useTexts('page_team')
    fireEvent.mouseDown(rollSelect())
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(allKqmStandardKeys.length + 2)
    expect(options[0]!.textContent).toBe('Same as the main (28)')
    allKqmStandardKeys.forEach((k, i) => {
      expect(options[i + 1]!.textContent).toBe(
        kqmStandardName(t, k) + kqmStandardDetail(t, k)
      )
    })
    expect(options.at(-1)!.textContent).toBe('Custom')
  })

  it('warns when the choice exceeds the main and hands the search that standard', async () => {
    await open()
    expect(screen.queryByText(/More rolls than the main/)).toBeNull()
    await choose('Top')
    expect(screen.getByText(/More rolls than the main/)).toBeTruthy()
    await search()
    expect(findBestTeams.mock.calls[0]![0]).toMatchObject({
      standard: 'top',
      rollKey: 'standard:top',
      main: 'HuTao',
      openTeamId: teamId,
      kqmTab: true,
    })
  })

  it('Custom takes a number from 10 to 45 and hands it over', async () => {
    await open()
    await choose('Custom')
    const field = screen.getByLabelText(
      'Useful rolls (10-45)'
    ) as HTMLInputElement
    expect(field.value).toBe('28')
    fireEvent.change(field, { target: { value: '33' } })
    fireEvent.change(field, { target: { value: '99' } })
    expect(field.getAttribute('aria-invalid')).toBe('true')
    fireEvent.blur(field)
    expect(field.value).toBe('45')
    fireEvent.change(field, { target: { value: '33' } })
    expect(readPrefs().roll).toEqual({ kind: 'custom', rolls: 33 })
    await search()
    expect(findBestTeams.mock.calls[0]![0].standard).toEqual(
      kqmStandardOf({ rolls: 33 })
    )
  })

  it('an unbuilt main has no Same as the main and starts from the team’s KQM standard', async () => {
    writePrefs({
      base: 'mine',
      added: [],
      ignored: [],
      locked: [],
      roll: { kind: 'main' },
    })
    searchMainRolls.mockResolvedValue(undefined)
    for (const { id } of database.arts.values) database.arts.remove(id)
    database.teams.set(teamId, (team) => {
      team.teamOpt = {
        ...initTeamOpt(),
        kqm: { ...defaultTeamOptKqm, standard: 'great' },
      }
    })
    await open()
    expect(screen.getByText('no build: TC build')).toBeTruthy()
    expect(rollSelect().textContent).toBe('Great')
    fireEvent.mouseDown(rollSelect())
    expect(screen.getAllByRole('option')).toHaveLength(
      allKqmStandardKeys.length + 1
    )
    expect(screen.queryByRole('option', { name: /Same as/ })).toBeNull()
  })

  it('a built main whose rolls cannot be worked out says so', async () => {
    searchMainRolls.mockResolvedValue(undefined)
    await open()
    expect(screen.getByText(/Useful rolls cannot be worked out/)).toBeTruthy()
    expect(rollSelect().textContent).not.toMatch(/Same as/)
  })

  it('works out the rolls again for another main and drops the late answer', async () => {
    await open()
    let late!: (v: unknown) => void
    searchMainRolls.mockImplementationOnce(
      () => new Promise((resolve) => (late = resolve))
    )
    searchMainRolls.mockResolvedValueOnce({ ...MAIN_ROLLS, rolls: 31 })
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Yelan'))
    await waitFor(() => expect(searchMainRolls).toHaveBeenCalledTimes(2))
    expect(button('Search').disabled).toBe(true)
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Furina'))
    await act(async () => late({ ...MAIN_ROLLS, rolls: 12 }))
    await screen.findByText('31 useful rolls (equipped build)')
    expect(searchMainRolls.mock.calls[2]![0].main).toBe('Furina')
    expect(screen.queryByText(/^12 useful/)).toBeNull()
  })

  it('a character without a real build gets the constellation chosen, owned or not', async () => {
    const view = await open()
    const cons = (name: string) =>
      screen.findByRole('button', {
        name: new RegExp(`^Constellation: ${name}, `),
      })
    const pick = async (name: string, c: number) => {
      fireEvent.click(await cons(name))
      fireEvent.click(
        await screen.findByRole('menuitem', { name: new RegExp(`^C${c}`) })
      )
    }
    // (Yelan has a build, Hu Tao too: hers is the main's place)
    await cons('Furina')
    for (const name of ['Yelan', 'Hu Tao'])
      expect(
        screen.queryByRole('button', { name: `Constellation: ${name}, C0` })
      ).toBeNull()
    await pick('Furina', 2)
    await pick('Zhongli', 1)
    expect((await cons('Furina')).textContent).toBe('TC C2')
    // (choosing it does not consider the character)
    expect(button(/^Furina, /).getAttribute('aria-pressed')).toBe('false')
    // (back to its own: nothing chosen)
    await pick('Zhongli', 0)
    expect(readPrefs().constellations).toEqual({ Furina: 2 })
    await search()
    expect(findBestTeams.mock.calls[0]![0].constellations).toEqual({
      Furina: 2,
    })
    view.unmount()
    await open()
  })

  it('an unbuilt main gets a constellation too', async () => {
    searchMainRolls.mockResolvedValue(undefined)
    for (const { id } of database.arts.values) database.arts.remove(id)
    await open()
    // (saved at C0: KQM's by default)
    fireEvent.click(button('Constellation: Hu Tao, C1'))
    expect(screen.getByRole('menuitem', { name: /^C1./ })).toBeTruthy()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'C0' }))
    await search()
    expect(findBestTeams.mock.calls[0]![0].constellations).toEqual({
      HuTao: 0,
    })
  })

  it('owned characters are on at opening; All adds the others; the choice is kept in the browser', async () => {
    const view = await open()
    const tile = (name: string) => button(new RegExp(`^${name}, `))
    expect(tile('Yelan').getAttribute('aria-pressed')).toBe('true')
    expect(tile('Yelan').getAttribute('aria-label')).toBe('Yelan, build')
    expect(tile('Zhongli').getAttribute('aria-label')).toBe('Zhongli, TC')
    // (every tile comes in a frame or two)
    await screen.findByRole('button', { name: /^Furina, / })
    expect(tile('Furina').getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('button', { name: /^Hu Tao, / })).toBeNull()
    fireEvent.click(tile('Yelan'))
    expect(readPrefs().ignored).toEqual(['Yelan'])
    fireEvent.click(button('All'))
    expect(tile('Furina').getAttribute('aria-pressed')).toBe('true')
    expect(tile('Yelan').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(tile('Furina'))
    view.unmount()
    await open()
    await screen.findByRole('button', { name: /^Furina, / })
    expect(tile('Furina').getAttribute('aria-pressed')).toBe('false')
    expect(tile('Yelan').getAttribute('aria-pressed')).toBe('true')
    expect(readPrefs().base).toBe('all')
    fireEvent.click(button('Mine'))
    await screen.findByRole('button', { name: /^Layla, / })
    expect(tile('Layla').getAttribute('aria-pressed')).toBe('false')
    expect(tile('Yelan').getAttribute('aria-pressed')).toBe('true')
  })

  it('a character obtained later starts switched on, with the choices made before kept', async () => {
    const view = await open()
    const tile = (name: string) => button(new RegExp(`^${name}, `))
    await screen.findByRole('button', { name: /^Layla, / })
    fireEvent.click(tile('Layla'))
    fireEvent.click(tile('Yelan'))
    view.unmount()
    database.chars.getWithInitWeapon('Furina')
    await open()
    await screen.findByRole('button', { name: /^Layla, / })
    expect(tile('Furina').getAttribute('aria-pressed')).toBe('true')
    expect(tile('Layla').getAttribute('aria-pressed')).toBe('true')
    expect(tile('Yelan').getAttribute('aria-pressed')).toBe('false')
  })

  it('Mine has the characters added by hand, not those a save added', async () => {
    database.chars.getWithInitWeapon('Furina')
    database.chars.getWithInitWeapon('Bennett')
    markAdded(database, ['Bennett'])
    await open()
    const tile = (name: string) => button(new RegExp(`^${name}, `))
    await screen.findByRole('button', { name: /^Bennett, / })
    expect(tile('Furina').getAttribute('aria-pressed')).toBe('true')
    expect(tile('Bennett').getAttribute('aria-pressed')).toBe('false')
  })

  it('a Traveler’s tile shows its name and its element', async () => {
    database.chars.getWithInitWeapon('TravelerGeo')
    await open()
    const tile = button('Lumine · Geo, TC')
    expect(within(tile).getByText('Lumine')).toBeTruthy()
    expect(within(tile.parentElement!).getByText('Geo')).toBeTruthy()
    // (among the others by name)
    const names = within(screen.getByRole('group', { name: /^Characters/ }))
      .getAllByRole('button', { name: /, (build|TC)$/ })
      .map((b) => b.getAttribute('aria-label')!.replace(/, .*/, ''))
    expect(names.slice(0, 3)).toEqual(['Lumine · Geo', 'Xingqiu', 'Yelan'])
  })

  it('the characters are one stop of the Tab key, the arrows move among them', async () => {
    await open()
    const group = screen.getByRole('group', { name: /^Characters/ })
    const stops = () =>
      within(group)
        .getAllByRole('button')
        .filter((b) => b.tabIndex === 0)
    expect(stops()).toEqual([button('Xingqiu, build')])
    const press = (key: string) =>
      fireEvent.keyDown(document.activeElement!, { key })
    act(() => button('Xingqiu, build').focus())
    press('ArrowRight')
    expect(document.activeElement).toBe(button('Always in the team: Xingqiu'))
    expect(stops()).toEqual([document.activeElement])
    press('ArrowRight')
    expect(document.activeElement).toBe(button('Yelan, build'))
    press('ArrowLeft')
    press('Home')
    expect(document.activeElement).toBe(button('Xingqiu, build'))
    // (filtered away: the first shown takes its place)
    fireEvent.change(screen.getByLabelText('Search a character'), {
      target: { value: 'yel' },
    })
    await waitFor(() => expect(stops()).toEqual([button('Yelan, build')]))
  })

  it('finds characters by name and by element', async () => {
    await open()
    await screen.findByRole('button', { name: /^Furina, / })
    fireEvent.change(screen.getByLabelText('Search a character'), {
      target: { value: 'xing' },
    })
    await screen.findByRole('button', { name: /^Xingqiu, / })
    expect(screen.queryByRole('button', { name: /^Yelan, / })).toBeNull()
    fireEvent.change(screen.getByLabelText('Search a character'), {
      target: { value: '' },
    })
    fireEvent.mouseDown(screen.getByLabelText('Element'))
    fireEvent.click(screen.getByRole('option', { name: 'Geo' }))
    await screen.findByRole('button', { name: /^Zhongli, / })
    expect(screen.queryByRole('button', { name: /^Yelan, / })).toBeNull()
  })

  it('locks up to three companions and never both Travelers in one team', async () => {
    await open()
    const lock = (name: string) =>
      screen.findByRole('button', {
        name: `Always in the team: ${name}`,
      }) as Promise<HTMLButtonElement>
    fireEvent.click(button('All'))
    await lock('Zhongli')
    // (the Travelers told apart by their element)
    fireEvent.click(await lock('Lumine · Anemo'))
    expect((await lock('Lumine · Geo')).disabled).toBe(true)
    fireEvent.click(await lock('Yelan'))
    expect((await lock('Xingqiu')).disabled).toBe(false)
    fireEvent.click(await lock('Zhongli'))
    expect((await lock('Xingqiu')).disabled).toBe(true)
    expect((await lock('Zhongli')).getAttribute('aria-pressed')).toBe('true')
    await search()
    const { locked } = findBestTeams.mock.calls[0]![0] as FindBestTeamsArgs
    expect(locked).toHaveLength(3)
    expect(locked).toEqual(expect.arrayContaining(['Yelan', 'Zhongli']))
  })

  it('Search is disabled with the reason when fewer than three companions are on', async () => {
    await open()
    fireEvent.click(button(/^Yelan, /))
    expect(button('Search').disabled).toBe(true)
    expect(screen.getByText('At least 3 companions are needed')).toBeTruthy()
  })

  it('says for how many possible teams a rotation is ready', async () => {
    await open()
    expect(
      screen.getByText('Rotation ready for 1 of the possible teams')
    ).toBeTruthy()
  })
})

it('writes nothing to the database', async () => {
  const before = stored(database)
  await open()
  await search()
  fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Details' }))
  expect(stored(database)).toBe(before)
})

it('every control has a name, and the dialog too', async () => {
  await open({ onSave: () => {} })
  const named = () => {
    for (const role of ['button', 'combobox', 'textbox', 'spinbutton', 'link'])
      for (const el of screen.queryAllByRole(role))
        expect(
          within(el.parentElement!).queryAllByRole(role, { name: /\S/ })
        ).toContain(el)
  }
  expect(
    screen.getByRole('dialog', { name: 'Find the best teams' })
  ).toBeTruthy()
  await choose('Custom')
  named()
  await search()
  for (const details of screen.getAllByRole('button', { name: 'Details' }))
    fireEvent.click(details)
  named()
})

it('Close ends the dialog, a click outside not while it runs', async () => {
  const run = heldSearch()
  await open()
  fireEvent.click(button('Search'))
  await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
  fireEvent.click(document.querySelector('.MuiBackdrop-root')!)
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(button('Close'))
  expect(onClose).toHaveBeenCalledTimes(1)
  await run.end(outcome())
})
