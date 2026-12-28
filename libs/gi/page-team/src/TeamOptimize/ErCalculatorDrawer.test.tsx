// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  updateEnergyCalcMember,
} from '@genshin-optimizer/engine/energy'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { teamCalculatorTargets } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  LoadoutDatum,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { createTheme, Drawer, ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EnergyGear } from './energyEstimate'
import type { EnergyFight } from './KqmEnergyCalculator'
import { calculatorDrawerZ, KqmEnergyCalculator } from './KqmEnergyCalculator'
import { settingsJson } from './settingsJson'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      if (key === 'charNames_gen:TravelerF') return 'Lumine'
      let text =
        typeof options === 'string'
          ? options
          : String(options?.['defaultValue'] ?? key.split('.').at(-1))
      if (typeof options === 'object')
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    },
  }),
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
}))

afterEach(cleanup)

const keys: CharacterKey[] = ['Bennett', 'Xingqiu', 'Xiangling', 'Sucrose']
const members = keys.map((characterKey) => ({ characterKey }) as TeamOptMember)
const constellations = { Bennett: 6, Xingqiu: 6, Xiangling: 6, Sucrose: 6 }
// (Bennett may hold a Favonius: its catcher's select shows)
const gear: EnergyGear = {
  constellation: () => 6,
  weapons: (k) =>
    k === 'Bennett' ? [{ key: 'FavoniusSword', refinement: 5 }] : [],
}
const theme = createTheme({ palette: { mode: 'dark' } })
/** The calculator in its drawer, over a run window, as Team optimize opens it */
function InDrawer({
  written = false,
  onClose,
}: {
  written?: boolean
  onClose?: () => void
}) {
  const [settings, setSettings] = useState<TeamOptEnergyCalculator>(() => {
    const settings = defaultEnergyCalculator(
      keys,
      20,
      'Bennett',
      constellations
    )
    settings.enemyParticles = 0
    if (written)
      settings.timeline = {
        rotation: {
          members: keys,
          frames: 1200,
          repeat: true,
          active: [{ frame: 0, character: 'Bennett' }],
          events: [
            { kind: 'burst', frame: 50, character: 'Bennett', amount: 60 },
            {
              kind: 'particle',
              frame: 400,
              catcher: 'Bennett',
              element: 'pyro',
              amount: 10,
            },
          ],
        },
      }
    return settings
  })
  return (
    <ThemeProvider theme={theme}>
      <Drawer
        anchor="right"
        open
        onClose={onClose}
        sx={(t) => ({ zIndex: calculatorDrawerZ(t) })}
        data-testid="drawer"
      >
        <KqmEnergyCalculator
          members={members}
          kqm={undefined}
          gear={gear}
          settings={settings}
          setSettings={(update) => setSettings(update)}
          fromRotation
        />
      </Drawer>
    </ThemeProvider>
  )
}
const zIndex = (el: Element) => Number(getComputedStyle(el).zIndex)

/** The calculator in Automatic ER: read-only but for the fight's settings (`setFight`) */
function Automatic({ setFight }: { setFight?: (fight: EnergyFight) => void }) {
  const [settings, setSettings] = useState<TeamOptEnergyCalculator>(() =>
    defaultEnergyCalculator(keys, 20, 'Bennett', constellations)
  )
  return (
    <ThemeProvider theme={theme}>
      <KqmEnergyCalculator
        members={members}
        kqm={undefined}
        gear={gear}
        settings={settings}
        setSettings={(update) => setSettings(update)}
        readOnly
        setFight={
          setFight &&
          ((fight) => {
            setFight(fight)
            setSettings((s) => ({ ...s, ...fight }))
          })
        }
      />
    </ThemeProvider>
  )
}

describe('the ER calculator in Automatic ER', () => {
  it('sets the opponent above the members, the rest worked out from the rotation', () => {
    const setFight = vi.fn()
    render(<Automatic setFight={setFight} />)
    const rng = screen.getByRole('combobox', { name: 'Particle RNG' })
    const tabs = screen.getByRole('tablist', { name: 'Members' })
    // (the opponent first: before the members' tabs)
    expect(
      rng.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    fireEvent.mouseDown(rng)
    fireEvent.click(screen.getByRole('option', { name: 'Worst case' }))
    expect(setFight).toHaveBeenLastCalledWith({
      clearTime: 90,
      enemyParticles: 9,
      rng: 'worst',
    })
    expect(rng.textContent).toBe('Worst case')
    const clear = screen.getByRole('textbox', { name: 'Clear time' })
    expect((clear as HTMLInputElement).disabled).toBe(false)
    fireEvent.change(clear, { target: { value: '120' } })
    fireEvent.blur(clear)
    expect(setFight).toHaveBeenLastCalledWith({
      clearTime: 120,
      enemyParticles: 9,
      rng: 'worst',
    })
    // (no Electro interval without two Electro members; the members' inputs are the rotation's,
    // shown as values)
    expect(
      screen.queryByRole('textbox', { name: 'Electro interval' })
    ).toBeNull()
    expect(
      screen.queryByRole('textbox', { name: /Bennett.*skill uses/i })
    ).toBeNull()
    expect(screen.getByText(/The opponent is yours to set/)).toBeTruthy()
  })

  it('gives a Favonius count set on a weapon’s card back to the rotation from Use rotation inputs, only with a way to save it', () => {
    const settings = defaultEnergyCalculator(
      keys,
      20,
      'Bennett',
      constellations
    )
    settings.members.Bennett = {
      ...settings.members.Bennett!,
      favoniusProcs: 0.8,
      edited: ['favoniusProcs'],
    }
    settings.timeline = {
      rotation: {
        members: keys,
        frames: 1200,
        repeat: true,
        active: [{ frame: 0, character: 'Bennett' }],
        events: [
          { kind: 'burst', frame: 50, character: 'Bennett', amount: 60 },
        ],
      },
    }
    const shown = (onUseRotationInputs?: () => void) =>
      render(
        <ThemeProvider theme={theme}>
          <KqmEnergyCalculator
            members={members}
            kqm={undefined}
            gear={gear}
            settings={settings}
            setSettings={() => undefined}
            readOnly
            fromRotation
            onUseRotationInputs={onUseRotationInputs}
          />
        </ThemeProvider>
      )
    const onUseRotationInputs = vi.fn()
    shown(onUseRotationInputs)
    expect(
      screen.getByText('Using rotation average with your edited energy inputs.')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Use rotation inputs' }))
    expect(onUseRotationInputs).toHaveBeenCalledOnce()
    cleanup()
    shown()
    expect(
      screen.queryByRole('button', { name: 'Use rotation inputs' })
    ).toBeNull()
  })

  it('says its rotation assumes no Sacrificial Skill resets, with the time it plays in with them, only when the two differ (an audit: 29 s against the writer’s 19.1 s)', () => {
    const settings = defaultEnergyCalculator(
      keys,
      29,
      'Bennett',
      constellations
    )
    const shown = (sacrificialRotationTime?: number) =>
      render(
        <ThemeProvider theme={theme}>
          <KqmEnergyCalculator
            members={members}
            kqm={undefined}
            gear={gear}
            settings={settings}
            setSettings={() => undefined}
            readOnly
            fromRotation
            sacrificialRotationTime={sacrificialRotationTime}
          />
        </ThemeProvider>
      )
    shown(19.1)
    expect(screen.getByText('29 s rotation')).toBeTruthy()
    expect(
      screen.getByText(
        'ER assumes no Sacrificial Skill resets: a 29.0 s rotation (it plays in 19.1 s with them).'
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Xingqiu/ }))
    expect(
      screen.getByText(/ER assumes no Sacrificial Skill resets/)
    ).toBeTruthy()
    cleanup()
    shown()
    expect(screen.queryByText(/Sacrificial/)).toBeNull()
    cleanup()
    shown(29)
    expect(screen.queryByText(/Sacrificial/)).toBeNull()
  })

  it('keeps the opponent read-only too without a way to save it', () => {
    render(<Automatic />)
    const rng = screen.getByRole('combobox', { name: 'Particle RNG' })
    expect(rng.getAttribute('aria-disabled')).toBe('true')
    const clear = screen.getByRole('textbox', { name: 'Clear time' })
    expect((clear as HTMLInputElement).disabled).toBe(true)
  })
})

describe('a Favonius weapon’s figures in the drawer', () => {
  const team: CharacterKey[] = ['Faruzan', 'TravelerCryo', 'Xingqiu', 'Bennett']
  const shown = (timeline = false) => {
    const settings = defaultEnergyCalculator(team, 20, 'Faruzan', {})
    settings.members.Faruzan = {
      ...settings.members.Faruzan!,
      favoniusProcs: 1,
      favoniusCatchBy: 'TravelerCryo',
    }
    if (timeline)
      settings.timeline = {
        rotation: {
          members: team,
          frames: 1200,
          repeat: true,
          active: [{ frame: 0, character: 'Faruzan' }],
          events: [
            { kind: 'burst', frame: 50, character: 'Faruzan', amount: 60 },
            { kind: 'favonius', frame: 100, character: 'Faruzan' },
            {
              kind: 'particle',
              frame: 400,
              catcher: 'Faruzan',
              element: 'anemo',
              amount: 10,
            },
          ],
        },
      }
    render(
      <ThemeProvider theme={theme}>
        <KqmEnergyCalculator
          members={team.map(
            (characterKey) => ({ characterKey }) as TeamOptMember
          )}
          kqm={undefined}
          gear={{
            constellation: () => 6,
            weapons: (k) =>
              k === 'Faruzan' ? [{ key: 'FavoniusWarbow', refinement: 5 }] : [],
          }}
          settings={settings}
          setSettings={() => undefined}
          readOnly
          fromRotation
        />
      </ThemeProvider>
    )
  }
  it('names a Traveler catcher as the game does, not by its key', () => {
    shown()
    expect(screen.getByText('× 1, caught by Lumine')).toBeTruthy()
    expect(screen.queryByText(/TravelerCryo \d/)).toBeNull()
  })
  it('says which way its figures are worked out', () => {
    shown()
    expect(
      screen.getByText(/^With Favonius \(R5\) · Rotation average:/)
    ).toBeTruthy()
    cleanup()
    shown(true)
    expect(
      screen.getByText(/^With Favonius \(R5\) · Timed rotation:/)
    ).toBeTruthy()
  })
})

describe('a Favonius count set on a weapon’s card, in Automatic ER', () => {
  // (the written rotation's: Bennett's Favonius, held, would trigger once a rotation, his to catch)
  const energy: RotationEnergy = {
    members: { Bennett: { favoniusProcs: 1, favoniusCatchBy: 'Bennett' } },
  }
  /** Automatic ER's calculator for what is saved: what its sync saves and its drawer shows */
  const automatic = (saved: TeamOptEnergyCalculator | undefined) =>
    automaticEnergyCalculator(
      keys,
      saved,
      20,
      'Bennett',
      constellations,
      energy
    )
  const favonius = {
    id: 'weapon_fav',
    key: 'FavoniusSword',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: 'Bennett',
    lock: false,
  } as ICachedWeapon
  /** A team of the four, its Team optimize settings on Automatic ER, in its own database */
  const teamIn = (storage: SandboxStorage) => {
    const database = new ArtCharDatabase(1, storage)
    for (const key of keys)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 6,
      })
    const ids = keys.map((key) => database.teamChars.new(key))
    const teamId = database.teams.new({
      loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
    })
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      energyCalculator: automatic(undefined),
    }
    database.teams.set(teamId, { teamOpt })
    return { database, teamId }
  }

  it('is saved, kept through a reload, an export and Automatic ER’s sync, and is what the drawer shows and a run counts (an audit: back to × 1 after a reload)', () => {
    const storage = new SandboxStorage()
    const { database, teamId } = teamIn(storage)
    // (the card's stepper, as Team optimize's weapon chooser saves it)
    const before = database.teams.get(teamId)!.teamOpt!
    database.teams.set(teamId, {
      teamOpt: {
        ...before,
        energyCalculator: updateEnergyCalcMember(
          before.energyCalculator!,
          keys,
          'Bennett',
          { favoniusProcs: 0.8 }
        ),
      },
    })
    // (the page reloaded: the database read again, Automatic ER worked out again)
    const saved = new ArtCharDatabase(1, storage).teams.get(teamId)!.teamOpt!
    expect(saved.energyCalculator?.members.Bennett?.favoniusProcs).toBe(0.8)
    const synced = automatic(saved.energyCalculator)
    // (the sync has nothing to write over it)
    expect(settingsJson(synced)).toBe(settingsJson(saved.energyCalculator))
    const restored = new ArtCharDatabase(1, new SandboxStorage())
    restored.importGOOD(
      structuredClone(database.exportGOOD()),
      false,
      false,
      false
    )
    expect(
      restored.teams.values.find((team) => team.teamOpt)?.teamOpt
        ?.energyCalculator
    ).toEqual(saved.energyCalculator)
    // (the drawer, read-only in Automatic, shows the card's count)
    render(
      <ThemeProvider theme={theme}>
        <KqmEnergyCalculator
          members={members}
          kqm={undefined}
          gear={gear}
          settings={synced}
          setSettings={() => undefined}
          readOnly
          fromRotation
        />
      </ThemeProvider>
    )
    expect(screen.getByText('× 0.8, caught by Bennett')).toBeTruthy()
    // (a run's Min ER with Bennett's Favonius: the saved calculator's, as the drawer's; not the
    // rotation's × 1)
    const run = teamCalculatorTargets(keys, { Bennett: favonius }, saved)
    expect(run).toEqual(
      calculateEnergyRecharge(
        keys,
        synced,
        { Bennett: 'FavoniusSword' },
        { Bennett: 5 }
      ).targets
    )
    expect(run).not.toEqual(
      teamCalculatorTargets(
        keys,
        { Bennett: favonius },
        { energySource: 'calculator', energyCalculator: automatic(undefined) }
      )
    )
  })
})

describe('the ER calculator in its drawer', () => {
  it('starts on Timed rotation with a written trace, the average and input controls kept', () => {
    render(<InDrawer written />)
    const method = within(
      screen.getByRole('radiogroup', { name: 'Calculation method' })
    )
    const timed = method.getByRole('radio', { name: 'Timed rotation' })
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
    fireEvent.click(method.getByRole('radio', { name: 'Rotation average' }))
    expect(method.getByRole('radio', { checked: true }).textContent).toBe(
      'Rotation average'
    )
    fireEvent.click(timed)
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
    const field = screen.getByRole('textbox', { name: /Bennett.*skill uses/i })
    fireEvent.change(field, { target: { value: '9' } })
    fireEvent.blur(field)
    expect(
      screen.getByText('Using rotation average with your edited energy inputs.')
    ).toBeTruthy()
    fireEvent.click(method.getByRole('radio', { name: 'Rotation average' }))
    expect((field as HTMLInputElement).value).toBe('9')
    fireEvent.click(timed)
    fireEvent.click(screen.getByRole('button', { name: 'Use rotation inputs' }))
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
  })

  it('explains how to unlock timed calculation without a written rotation', () => {
    render(<InDrawer />)
    const timed = screen.getByRole('radio', {
      name: 'Timed rotation',
    }) as HTMLButtonElement
    // (the default: the rotation average until there is a written rotation)
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(
      screen.getByText(
        'Using rotation average until a playable written rotation is available.'
      )
    ).toBeTruthy()
    // (the average chosen: Timed rotation again only once a rotation is written)
    fireEvent.click(screen.getByRole('radio', { name: 'Rotation average' }))
    expect(timed.disabled).toBe(true)
    expect(
      screen.getByText('Write a playable rotation to use timed tracking.')
    ).toBeTruthy()
  })

  it('opens every select’s menu over the drawer, and a choice is taken', () => {
    render(<InDrawer />)
    const drawer = screen.getByTestId('drawer')
    const selects = within(drawer).getAllByRole('combobox')
    expect(selects.length).toBeGreaterThanOrEqual(3)
    selects.forEach((_, i) => {
      const select = within(drawer).getAllByRole('combobox')[i]
      const before = select.textContent
      fireEvent.mouseDown(select)
      const list = screen.getByRole('listbox')
      const menu = list.closest('.MuiPopover-root, .MuiMenu-root')!
      expect(zIndex(menu)).toBeGreaterThan(zIndex(drawer))
      const options = within(list).getAllByRole('option')
      const other = options.find(
        (o) =>
          o.getAttribute('aria-selected') !== 'true' &&
          o.getAttribute('aria-disabled') !== 'true'
      )
      if (!other) return fireEvent.keyDown(list, { key: 'Escape' })
      fireEvent.click(other)
      expect(within(drawer).getAllByRole('combobox')[i].textContent).not.toBe(
        before
      )
    })
  })

  it('opens “How it works” over the drawer, and closing it leaves the calculator open', async () => {
    const onClose = vi.fn()
    render(<InDrawer onClose={onClose} />)
    const drawer = screen.getByTestId('drawer')
    const title = 'How Energy is calculated'
    const ways: ((dialog: HTMLElement) => void)[] = [
      (dialog) =>
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' })),
      (dialog) => fireEvent.keyDown(dialog, { key: 'Escape' }),
      (dialog) => {
        const around = dialog.querySelector('.MuiDialog-container')!
        fireEvent.mouseDown(around)
        fireEvent.click(around)
      },
    ]
    for (const close of ways) {
      fireEvent.click(within(drawer).getByText('How it works'))
      const dialog = screen
        .getByText(title)
        .closest<HTMLElement>('.MuiDialog-root')!
      expect(zIndex(dialog)).toBeGreaterThan(zIndex(drawer))
      close(dialog)
      await waitFor(() => expect(screen.queryByText(title)).toBeNull())
    }
    expect(onClose).not.toHaveBeenCalled()
  })
})
