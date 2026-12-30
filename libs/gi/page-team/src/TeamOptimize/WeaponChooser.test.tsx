// @vitest-environment jsdom

import {
  defaultEnergyCalculator,
  resetEnergyCalcMember,
  updateEnergyCalcMember,
} from '@genshin-optimizer/engine/energy'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { isWeaponGloballyExcluded } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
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
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WeaponCalcEnergyConfig } from './WeaponChooser'
import {
  isDefaultVisibleWeapon,
  WeaponGroup,
  WeaponSettings,
} from './WeaponChooser'

// the inventory the weapons dialog lists, and weapon names as a player's language shows them
const mocks = vi.hoisted(() => ({
  inventory: [] as unknown[],
  // (the inventory's subscribers, as the database's)
  listeners: new Set<() => void>(),
  pickerRenders: 0,
  names: {
    HarbingerOfDawn: 'Harbinger of Dawn',
    TheFlute: 'La Flûte',
  } as Record<string, string>,
}))
vi.mock('@genshin-optimizer/common/database-ui', async () => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (listener: () => void) => {
    mocks.listeners.add(listener)
    return () => mocks.listeners.delete(listener)
  }
  return {
    useDataManagerValues: () =>
      useSyncExternalStore(subscribe, () => mocks.inventory),
    useDataManagerEntries: () => [],
  }
})

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  // (the add-a-weapon picker reads its rarity filter)
  useDatabase: () => ({
    displayWeapon: {
      get: () => ({ rarity: [] }),
      follow: () => () => {},
      set: () => {},
    },
    weapons: {
      new: (weapon: object) => {
        mocks.inventory = [...mocks.inventory, { ...weapon, id: 'w_new' }]
        for (const listener of mocks.listeners) listener()
        return 'w_new'
      },
      get: (id: string) =>
        mocks.inventory.find((w) => (w as { id: string }).id === id),
    },
  }),
  useDBMeta: () => ({ gender: 'F' }),
  useOptConfig: () => undefined,
  useTeamChar: () => undefined,
}))
vi.mock('@genshin-optimizer/gi/sheets', () => ({
  getWeaponSheet: () => undefined,
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      if (key === 'charNames_gen:TravelerF') return 'Lumine'
      const [ns, name] = key.split(':')
      if (ns === 'weaponNames_gen') return mocks.names[name] ?? name
      let text =
        typeof options === 'string'
          ? options
          : String(
              options?.['defaultValue'] ??
                options?.['defaultValue_other'] ??
                key.split('.').at(-1)
            )
      if (typeof options === 'object') {
        if (options['count'] === 1 && options['defaultValue_one'])
          text = String(options['defaultValue_one'])
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      }
      return text
    },
  }),
}))
vi.mock('./MemberAvatar', () => ({
  MemberAvatar: ({ characterKey }: { characterKey: string }) => (
    <span data-avatar={characterKey} />
  ),
}))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
  WeaponName: ({ weaponKey }: { weaponKey: string }) => <>{weaponKey}</>,
  // (the add-a-weapon picker and the new weapon's editor)
  WeaponSelectionModal: ({
    show,
    onSelect,
  }: {
    show: boolean
    onSelect: (key: string) => void
  }) => {
    mocks.pickerRenders++
    return show ? (
      <button type="button" onClick={() => onSelect('HarbingerOfDawn')}>
        Pick HarbingerOfDawn
      </button>
    ) : null
  },
  WeaponEditor: ({
    weaponId,
    onClose,
  }: {
    weaponId: string
    onClose: () => void
  }) => (
    <button type="button" onClick={onClose} data-editing={weaponId}>
      Close editor
    </button>
  ),
}))

afterEach(async () => {
  cleanup()
  // (the dialog saves a frame after it closes: wait, or that save may run once jsdom is gone)
  await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
})

const theme = createTheme({ palette: { mode: 'dark' } })

const memberOf = (characterKey: CharacterKey) =>
  ({
    characterKey,
    teamCharId: `tc_${characterKey}`,
    teamChar: { optConfigId: `opt_${characterKey}` },
  }) as unknown as TeamOptMember

const swordMembers = [memberOf('Skirk'), memberOf('Furina')]
const allMembers = [...swordMembers, memberOf('Escoffier'), memberOf('Shenhe')]

const sword = (id: string, key: WeaponKey, refinement = 1): ICachedWeapon => ({
  id,
  key,
  level: 90,
  ascension: 6,
  refinement: refinement as ICachedWeapon['refinement'],
  location: '',
  lock: false,
})

const swords = [
  sword('w_azure', 'Azurelight', 1),
  sword('w_pjc', 'PrimordialJadeCutter', 1),
  sword('w_fav', 'FavoniusSword', 5),
]

function Harness({
  initialExcluded = [] as string[],
  initialExcludedMembers = {} as Record<string, CharacterKey[]>,
  calculatorMode = false,
  initialFavProcs = 1,
  onOpenCalculator,
  members = swordMembers,
  teamMembers = allMembers,
  adjust,
}: {
  initialExcluded?: string[]
  initialExcludedMembers?: Record<string, CharacterKey[]>
  calculatorMode?: boolean
  initialFavProcs?: number
  onOpenCalculator?: () => void
  members?: TeamOptMember[]
  teamMembers?: TeamOptMember[]
  adjust?: (calculator: TeamOptEnergyCalculator) => void
}) {
  const [excluded, setExcluded] = useState<string[]>(initialExcluded)
  const [excludedMembers, setExcludedMembers] = useState<
    Record<string, CharacterKey[]>
  >(initialExcludedMembers)
  const [weaponEnergy, setWeaponEnergy] = useState<
    Record<string, Partial<Record<CharacterKey, number>>>
  >({})
  const keys = teamMembers.map((m) => m.characterKey)
  const [calc, setCalc] = useState<TeamOptEnergyCalculator>(() => {
    const base = defaultEnergyCalculator(keys, 20, 'Skirk')
    base.members.Furina!.favoniusProcs = initialFavProcs
    base.members.Furina!.edited = ['favoniusProcs']
    base.members.Skirk!.favoniusProcs = 0
    adjust?.(base)
    return base
  })

  const onToggle = (weapon: ICachedWeapon) => {
    const exclSet = new Set(excluded)
    const blocked = excludedMembers[weapon.id]
    const ticked =
      !exclSet.has(weapon.id) &&
      (!blocked?.length ||
        members.some((m) => !blocked.includes(m.characterKey)))
    setExcluded(
      ticked
        ? [...new Set([...excluded, weapon.id])]
        : excluded.filter((id) => id !== weapon.id)
    )
    setExcludedMembers((prev) => {
      const next = { ...prev }
      delete next[weapon.id]
      return next
    })
  }

  const onToggleMember = (weapon: ICachedWeapon, ck: CharacterKey) => {
    const exclSet = new Set(excluded)
    const blocked = excludedMembers[weapon.id]
    const ticked =
      !exclSet.has(weapon.id) &&
      (!blocked?.length ||
        members.some((m) => !blocked.includes(m.characterKey)))
    if (!ticked) {
      setExcluded((prev) => prev.filter((id) => id !== weapon.id))
      const others = members.map((m) => m.characterKey).filter((k) => k !== ck)
      setExcludedMembers((prev) => ({ ...prev, [weapon.id]: others }))
      return
    }
    const nextSet = new Set(blocked ?? [])
    if (nextSet.has(ck)) nextSet.delete(ck)
    else nextSet.add(ck)
    if (!members.some((m) => !nextSet.has(m.characterKey))) {
      setExcluded((prev) => [...new Set([...prev, weapon.id])])
      setExcludedMembers((prev) => {
        const next = { ...prev }
        delete next[weapon.id]
        return next
      })
    } else {
      setExcludedMembers((prev) => {
        const next = { ...prev }
        if (nextSet.size) next[weapon.id] = [...nextSet]
        else delete next[weapon.id]
        return next
      })
    }
  }

  const calcEnergy: WeaponCalcEnergyConfig | undefined = calculatorMode
    ? {
        calculator: calc,
        updateMember: (ck, values) =>
          setCalc((prev) => updateEnergyCalcMember(prev, keys, ck, values)),
        resetMember: (ck, fields) =>
          setCalc((prev) => resetEnergyCalcMember(prev, ck, fields)),
        onOpenCalculator,
      }
    : undefined

  return (
    <ThemeProvider theme={theme}>
      <WeaponGroup
        type="sword"
        typeName="Sword"
        members={members}
        teamMembers={teamMembers}
        weapons={swords}
        teamData={undefined}
        excluded={new Set(excluded)}
        excludedMembers={excludedMembers}
        onToggle={onToggle}
        onToggleMember={onToggleMember}
        weaponEnergy={weaponEnergy}
        setWeaponEnergy={(id, ck, val) =>
          setWeaponEnergy((prev) => ({
            ...prev,
            [id]: { ...prev[id], [ck]: val },
          }))
        }
        memberMinEr={{ Furina: 180, Escoffier: 170 }}
        calcEnergy={calcEnergy}
        onOpenCalculator={onOpenCalculator}
        virtual
      />
    </ThemeProvider>
  )
}

describe('WeaponGroup per-member weapon restrictions', () => {
  it('shows Usable by toggles when 2+ members share a weapon type and lets you exclude Skirk from Favonius', () => {
    render(<Harness />)
    const favCard = document.querySelector('[data-weapon-id="w_fav"]')!
    expect(within(favCard as HTMLElement).getByText('Usable by')).toBeTruthy()
    const skirkBtn = within(favCard as HTMLElement).getByRole('button', {
      name: 'Allow Skirk to use FavoniusSword',
    })
    const furinaBtn = within(favCard as HTMLElement).getByRole('button', {
      name: 'Allow Furina to use FavoniusSword',
    })
    expect(skirkBtn.getAttribute('aria-pressed')).toBe('true')
    expect(furinaBtn.getAttribute('aria-pressed')).toBe('true')
    // Exclude Skirk: Favonius stays ticked, allowed only for Furina
    fireEvent.click(skirkBtn)
    expect(skirkBtn.getAttribute('aria-pressed')).toBe('false')
    expect(furinaBtn.getAttribute('aria-pressed')).toBe('true')
    expect(
      (within(favCard as HTMLElement).getByRole('checkbox') as HTMLInputElement)
        .checked
    ).toBe(true)
    // Excluding the last allowed member unticks the weapon
    fireEvent.click(furinaBtn)
    expect(
      (within(favCard as HTMLElement).getByRole('checkbox') as HTMLInputElement)
        .checked
    ).toBe(false)
  })

  it('ticks an unticked weapon for one member in a single click and warns if a member has none', () => {
    render(<Harness initialExcluded={['w_azure', 'w_pjc', 'w_fav']} />)
    const favCard = document.querySelector('[data-weapon-id="w_fav"]')!
    const furinaBtn = within(favCard as HTMLElement).getByRole('button', {
      name: 'Allow Furina to use FavoniusSword',
    })
    // 1 click enables Favonius for Furina ONLY
    fireEvent.click(furinaBtn)
    expect(furinaBtn.getAttribute('aria-pressed')).toBe('true')
    expect(
      within(favCard as HTMLElement)
        .getByRole('button', { name: 'Allow Skirk to use FavoniusSword' })
        .getAttribute('aria-pressed')
    ).toBe('false')
    // Warns specifically that Skirk has no weapons ticked
    expect(screen.getByText(/Skirk/)).toBeTruthy()
    expect(screen.getByText(/select at least one weapon/)).toBeTruthy()
  })

  it('hides Usable by when only one member wields the weapon type', () => {
    render(<Harness members={[memberOf('Skirk')]} />)
    expect(screen.queryByText('Usable by')).toBeNull()
  })
})

describe('WeaponGroup ER & Favonius energy UX', () => {
  it('in ER calculator mode, shows live Favonius savings and lets you edit triggers right on the card', () => {
    const onOpenCalculator = vi.fn()
    render(
      <Harness
        calculatorMode
        initialExcludedMembers={{ w_fav: ['Skirk'] }}
        initialFavProcs={1}
        onOpenCalculator={onOpenCalculator}
      />
    )
    const favCard = document.querySelector('[data-weapon-id="w_fav"]')!
    // Shows live calculated −X savings right on the pill for Furina-only Favonius
    const energyBtn = within(favCard as HTMLElement).getByRole('button', {
      name: /−\d/,
    })
    fireEvent.click(energyBtn)
    // Opens ER calculator panel (NOT dead manual "ER needed" inputs)
    expect(
      within(favCard as HTMLElement).getByText('ER calculator (per build)')
    ).toBeTruthy()
    expect(within(favCard as HTMLElement).queryByText('Less ER')).toBeNull()
    expect(
      within(favCard as HTMLElement).getAllByText(/→/).length
    ).toBeGreaterThan(0)
    // Stepping triggers to 0 updates the card immediately to warn about 0 triggers
    fireEvent.click(
      within(favCard as HTMLElement).getByRole('button', {
        name: 'Furina triggers per rotation −1',
      })
    )
    expect(
      within(favCard as HTMLElement).getByText(
        /Set triggers above 0 to count this weapon’s energy/
      )
    ).toBeTruthy()
    // Shortcut opens the full ER calculator
    fireEvent.click(
      within(favCard as HTMLElement).getByRole('button', {
        name: 'ER calculator',
      })
    )
    expect(onOpenCalculator).toHaveBeenCalledOnce()
  })

  it('says what × and caught by mean, and gives a Favonius count set by hand back to the rotation', () => {
    render(
      <Harness calculatorMode initialExcludedMembers={{ w_fav: ['Skirk'] }} />
    )
    const favCard = document.querySelector(
      '[data-weapon-id="w_fav"]'
    ) as HTMLElement
    fireEvent.click(within(favCard).getByRole('button', { name: /−\d/ }))
    expect(
      within(favCard).getByText('caught by').getAttribute('aria-label')
    ).toBe(
      'How many times Favonius triggers a rotation (3 particles each), and who is on the field to catch them.'
    )
    const note = 'Set by hand: the ER calculator uses the rotation average.'
    expect(within(favCard).getByText(note)).toBeTruthy()
    fireEvent.click(
      within(favCard).getByRole('button', { name: 'Use rotation' })
    )
    expect(within(favCard).queryByText(note)).toBeNull()
    // (set again: the stepper marks it set by hand)
    fireEvent.click(
      within(favCard).getByRole('button', {
        name: 'Furina triggers per rotation +1',
      })
    )
    expect(within(favCard).getByText(note)).toBeTruthy()
  })

  it('says which way its ER figures are worked out, and names a Traveler catcher as the game does', () => {
    const team = [...allMembers.slice(0, 3), memberOf('TravelerCryo')]
    const favCard = () =>
      document.querySelector('[data-weapon-id="w_fav"]') as HTMLElement
    const open = () =>
      fireEvent.click(within(favCard()).getByRole('button', { name: /−\d/ }))
    // (set by hand: the rotation average)
    render(
      <Harness
        calculatorMode
        initialExcludedMembers={{ w_fav: ['Skirk'] }}
        teamMembers={team}
        adjust={(c) => {
          c.members.Furina!.favoniusCatchShares = { Furina: 1, TravelerCryo: 1 }
        }}
      />
    )
    open()
    expect(within(favCard()).getByText(/^Rotation average:/)).toBeTruthy()
    expect(
      within(favCard()).getByText('As played: Furina 50% · Lumine 50%')
    ).toBeTruthy()
    expect(within(favCard()).queryByText(/TravelerCryo \d/)).toBeNull()
    cleanup()
    // (from the written rotation: timed)
    render(
      <Harness
        calculatorMode
        initialExcludedMembers={{ w_fav: ['Skirk'] }}
        teamMembers={team}
        adjust={(c) => {
          delete c.members.Furina!.edited
          c.timeline = {
            rotation: {
              members: team.map((m) => m.characterKey),
              frames: 1200,
              repeat: true,
              active: [{ frame: 0, character: 'Furina' }],
              events: [
                { kind: 'burst', frame: 50, character: 'Furina', amount: 60 },
                { kind: 'favonius', frame: 100, character: 'Furina' },
                {
                  kind: 'particle',
                  frame: 400,
                  catcher: 'Furina',
                  element: 'hydro',
                  amount: 10,
                },
              ],
            },
          }
        }}
      />
    )
    open()
    expect(within(favCard()).getByText(/^Timed rotation:/)).toBeTruthy()
    expect(within(favCard()).queryByText(/^Rotation average:/)).toBeNull()
  })

  it('says a Favonius passive gives Energy, not that it has no passive effects', () => {
    for (const calculatorMode of [true, false]) {
      render(<Harness calculatorMode={calculatorMode} />)
      const card = (id: string) =>
        document.querySelector(`[data-weapon-id="${id}"]`) as HTMLElement
      expect(
        within(card('w_fav')).getByText('Its passive gives Energy: see ⚡')
      ).toBeTruthy()
      expect(within(card('w_fav')).queryByText('No passive effects')).toBeNull()
      expect(
        within(card('w_azure')).getByText('No passive effects')
      ).toBeTruthy()
      cleanup()
    }
  })

  it('in manual ER mode, shows Less ER with positive −% input, live resulting Min ER and Calculate ER shortcut', () => {
    const onOpenCalculator = vi.fn()
    render(
      <Harness calculatorMode={false} onOpenCalculator={onOpenCalculator} />
    )
    const favCard = document.querySelector('[data-weapon-id="w_fav"]')!
    fireEvent.click(within(favCard as HTMLElement).getByText('Energy'))
    expect(within(favCard as HTMLElement).getByText('Less ER')).toBeTruthy()
    // Shows current Min ER for Furina (180%) and "No min ER" for Skirk
    expect(within(favCard as HTMLElement).getByText('180%')).toBeTruthy()
    expect(
      within(favCard as HTMLElement).getAllByText('No min ER').length
    ).toBeGreaterThan(0)
    // Typing 26 shows → 154% live
    const furinaInput = within(favCard as HTMLElement).getByLabelText(
      'Furina ER reduction (%)'
    )
    fireEvent.change(furinaInput, { target: { value: '26' } })
    fireEvent.blur(furinaInput)
    expect(within(favCard as HTMLElement).getByText('→ 154%')).toBeTruthy()
    // Shortcut to ER calculator
    fireEvent.click(within(favCard as HTMLElement).getByText('Calculate ER'))
    expect(onOpenCalculator).toHaveBeenCalledOnce()
  })
})

describe('isDefaultVisibleWeapon', () => {
  it('shows and enables only 3★–5★ weapons at level 70 and above by default', () => {
    expect(isDefaultVisibleWeapon({ key: 'DullBlade', level: 70 })).toBe(false)
    expect(isDefaultVisibleWeapon({ key: 'SilverSword', level: 70 })).toBe(
      false
    )
    expect(isDefaultVisibleWeapon({ key: 'HarbingerOfDawn', level: 69 })).toBe(
      false
    )
    expect(isDefaultVisibleWeapon({ key: 'HarbingerOfDawn', level: 70 })).toBe(
      true
    )
    expect(isDefaultVisibleWeapon({ key: 'FavoniusSword', level: 69 })).toBe(
      false
    )
    expect(isDefaultVisibleWeapon({ key: 'FavoniusSword', level: 70 })).toBe(
      true
    )
    expect(
      isDefaultVisibleWeapon({ key: 'PrimordialJadeCutter', level: 1 })
    ).toBe(false)
    expect(
      isDefaultVisibleWeapon({ key: 'PrimordialJadeCutter', level: 90 })
    ).toBe(true)
  })

  it('excludes 1–2★ and sub-Lv70 weapons by default unless explicitly included', () => {
    const dull = { id: 'w_dull', key: 'DullBlade' as WeaponKey, level: 70 }
    const hod = { id: 'w_hod', key: 'HarbingerOfDawn' as WeaponKey, level: 90 }
    const low4 = { id: 'w_low4', key: 'FavoniusSword' as WeaponKey, level: 60 }
    const high4 = { id: 'w_hi4', key: 'FavoniusSword' as WeaponKey, level: 70 }
    const empty = { excludedWeapons: [] as string[] }
    expect(isWeaponGloballyExcluded(dull, empty)).toBe(true)
    expect(isWeaponGloballyExcluded(hod, empty)).toBe(false)
    expect(isWeaponGloballyExcluded(low4, empty)).toBe(true)
    expect(isWeaponGloballyExcluded(high4, empty)).toBe(false)
    expect(
      isWeaponGloballyExcluded(dull, {
        excludedWeapons: [],
        includedWeapons: ['w_dull'],
      })
    ).toBe(false)
    // (ticked by hand while 3★ were off by default, then unticked)
    expect(
      isWeaponGloballyExcluded(hod, {
        excludedWeapons: ['w_hod'],
        includedWeapons: ['w_hod'],
      })
    ).toBe(true)
    expect(
      isWeaponGloballyExcluded(high4, { excludedWeapons: ['w_hi4'] })
    ).toBe(true)
  })
})

describe('Weapons too tile', () => {
  const tile = (weapons: ICachedWeapon[]) => {
    mocks.inventory = weapons
    render(
      <ThemeProvider theme={theme}>
        <WeaponSettings
          members={swordMembers}
          teamData={undefined}
          teamOpt={{ ...initTeamOpt(), optimizeWeapons: true }}
          setTeamOpt={() => {}}
        />
      </ThemeProvider>
    )
    return screen.getByRole('button', { name: 'Weapons to choose from' })
      .textContent
  }

  it('says each member keeps its own weapon when none is ticked, not 0/0 (audit: starter weapons only)', () => {
    expect(
      tile([
        { ...sword('w_dull', 'DullBlade'), level: 1, location: 'Skirk' },
        { ...sword('w_silver', 'SilverSword'), level: 1, location: 'Furina' },
      ])
    ).toContain('None ticked: own weapons kept')
  })

  it('counts the ticked weapons when there are some', () => {
    expect(tile(swords)).toContain('3/3 weapons')
  })
})

describe('Team optimize weapons dialog: search and quick picks', () => {
  const owned = (id: string, key: WeaponKey, level: number) => ({
    ...sword(id, key),
    level,
  })
  const inventory = [
    owned('w_azure', 'Azurelight', 90),
    owned('w_fav', 'FavoniusSword', 90),
    owned('w_flute', 'TheFlute', 60),
    owned('w_hod', 'HarbingerOfDawn', 90),
    owned('w_cool', 'CoolSteel', 50),
    owned('w_dull', 'DullBlade', 90),
  ]

  function Chooser({ initial }: { initial?: Partial<TeamOpt> }) {
    const [teamOpt, setTeamOpt] = useState(
      () =>
        ({
          optimizeWeapons: true,
          excludedWeapons: [],
          weaponEnergy: {},
          ...initial,
        }) as unknown as TeamOpt
    )
    return (
      <ThemeProvider theme={theme}>
        <WeaponSettings
          members={swordMembers}
          teamData={undefined}
          teamOpt={teamOpt}
          setTeamOpt={(update) =>
            setTeamOpt((o) => {
              const next = structuredClone(o)
              return update(next) ?? next
            })
          }
        />
      </ThemeProvider>
    )
  }

  const card = (id: string) =>
    document.querySelector<HTMLElement>(`[data-weapon-id="${id}"]`)
  const ticked = (id: string) =>
    (within(card(id)!).getByRole('checkbox') as HTMLInputElement).checked
  const pressed = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('aria-pressed')
  const search = (value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: 'Search weapons' }), {
      target: { value },
    })

  async function open(initial?: Partial<TeamOpt>) {
    mocks.inventory = inventory
    render(<Chooser initial={initial} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Weapons to choose from' })
    )
    await waitFor(() => expect(card('w_azure')).toBeTruthy())
  }

  it('finds a hidden weapon by name, ticks it, and keeps the counts of the whole list', async () => {
    await open()
    expect(card('w_cool')).toBeNull()
    expect(ticked('w_hod')).toBe(true)
    expect(screen.getAllByText('3 of 3').length).toBeGreaterThan(0)
    search('STEEL  cool')
    await waitFor(() => expect(card('w_cool')).toBeTruthy())
    expect(card('w_azure')).toBeNull()
    expect(ticked('w_cool')).toBe(false)
    expect(screen.getAllByText('3 of 3').length).toBeGreaterThan(0)
    fireEvent.click(within(card('w_cool')!).getByRole('checkbox'))
    expect(ticked('w_cool')).toBe(true)
    expect(screen.getAllByText('4 of 4').length).toBeGreaterThan(0)
    // (by the name in the player's language, accents and case ignored)
    search('FLUTE')
    await waitFor(() => expect(card('w_flute')).toBeTruthy())
    expect(card('w_cool')).toBeNull()
    search('zzz')
    expect(await screen.findByText('No weapon matches “zzz”')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    await waitFor(() => expect(card('w_azure')).toBeTruthy())
    // (ticked, it stays in the list; the other hidden ones are hidden again)
    expect(ticked('w_cool')).toBe(true)
    expect(card('w_dull')).toBeNull()
  })

  it('“All 3–5★” is what counts by default; “All 4–5★” unticks the 3★ weapons', async () => {
    await open({ excludedWeapons: ['w_azure'], includedWeapons: ['w_dull'] })
    expect(pressed('All 4–5★')).toBe('false')
    expect(pressed('All 3–5★')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'All 3–5★' }))
    await waitFor(() => expect(ticked('w_azure')).toBe(true))
    expect(ticked('w_hod')).toBe(true)
    expect(ticked('w_fav')).toBe(true)
    expect(card('w_cool')).toBeNull()
    expect(card('w_dull')).toBeNull()
    expect(pressed('All 3–5★')).toBe('true')
    expect(pressed('All 4–5★')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'All 4–5★' }))
    await waitFor(() => expect(ticked('w_hod')).toBe(false))
    expect(ticked('w_azure')).toBe(true)
    expect(ticked('w_fav')).toBe(true)
    expect(pressed('All 4–5★')).toBe('true')
    expect(pressed('All 3–5★')).toBe('false')
    // (shown, the hidden ones stay unticked under “All 4–5★”)
    fireEvent.click(
      screen.getByRole('button', { name: 'Show 1–2★ & under level 70 (3)' })
    )
    await waitFor(() => expect(card('w_dull')).toBeTruthy())
    for (const id of ['w_flute', 'w_hod', 'w_cool', 'w_dull'])
      expect(ticked(id)).toBe(false)
  })

  // (what the editor saves)
  const save = (id: string, change: object) =>
    act(() => {
      mocks.inventory = mocks.inventory.map((w) =>
        (w as { id: string }).id === id ? { ...(w as object), ...change } : w
      )
      for (const listener of mocks.listeners) listener()
    })
  const edit = (id: string) =>
    fireEvent.click(
      within(card(id)!).getByRole('button', { name: 'Edit weapon' })
    )
  const editor = () => document.querySelector<HTMLElement>('[data-editing]')
  const closeEditor = () => fireEvent.click(editor()!)

  it('edits a weapon from its card: a ticked one stays ticked and in the list below level 70', async () => {
    Element.prototype.scrollIntoView = () => {}
    await open()
    edit('w_fav')
    expect(editor()!.dataset['editing']).toBe('w_fav')
    save('w_fav', { level: 60 })
    // (off the list while below level 70 and not ticked for it: its editor stays open)
    expect(editor()).toBeTruthy()
    closeEditor()
    expect(editor()).toBeNull()
    await waitFor(() => expect(card('w_fav')).toBeTruthy())
    expect(ticked('w_fav')).toBe(true)
    expect(card('w_fav')!.textContent).toContain('Lv. 60')
  })

  it('leaves an unticked weapon unticked after an edit, and nothing changes when the editor is only looked at', async () => {
    Element.prototype.scrollIntoView = () => {}
    await open({ excludedWeapons: ['w_fav'] })
    const looks = card('w_azure')!.className
    edit('w_azure')
    closeEditor()
    expect(card('w_azure')!.className).toBe(looks)
    edit('w_fav')
    save('w_fav', { refinement: 5 })
    closeEditor()
    expect(ticked('w_fav')).toBe(false)
    expect(card('w_fav')!.textContent).toContain('R5')
  })

  it('takes a weapon deleted in its editor off the list', async () => {
    await open()
    edit('w_fav')
    act(() => {
      mocks.inventory = mocks.inventory.filter(
        (w) => (w as { id: string }).id !== 'w_fav'
      )
      for (const listener of mocks.listeners) listener()
    })
    closeEditor()
    expect(editor()).toBeNull()
    expect(card('w_fav')).toBeNull()
    expect(card('w_azure')).toBeTruthy()
  })

  it('shows all about a weapon over its picture or name', async () => {
    await open()
    // (jsdom has no PointerEvent: its pointerType set by hand)
    fireEvent(
      within(card('w_fav')!).getByText('FavoniusSword'),
      Object.assign(new MouseEvent('pointerover', { bubbles: true }), {
        pointerType: 'mouse',
      })
    )
    const tip = await screen.findByRole('tooltip')
    // juanlab: "Lv." è tradotto (ui:levelShort) nei dettagli dell'arma: si controlla il livello
    expect(tip.textContent).toContain('90/90')
    expect(tip.textContent).toContain('FavoniusSword')
  })

  it('adds a weapon from a group: its picker is drawn once opened, and the new one (a 3★ at level 1 here) shows ticked, in view and lit', async () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute('data-weapon-id') ?? '')
    }
    mocks.pickerRenders = 0
    await open()
    expect(mocks.pickerRenders).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Pick HarbingerOfDawn' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Close editor' }))
    await waitFor(() => expect(card('w_new')).toBeTruthy())
    expect(ticked('w_new')).toBe(true)
    expect(scrolled).toEqual(['w_new'])
    expect(card('w_new')!.className).not.toBe(card('w_azure')!.className)
  })
})
